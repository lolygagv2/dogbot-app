import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/network/websocket_client.dart';
import '../../core/utils/conn_trace.dart';
import '../../data/datasources/frame_feed_api.dart';
import '../../data/models/frame_feed.dart';
import 'auth_provider.dart';
import 'dog_identity_provider.dart';

/// Frame Feed v1 (shared contract 1.0, F5): the frame feed fields of the
/// relay's status payload. All false / 0 with no status (local / AP link,
/// signed out, relay flag off).
final frameFeedStatusProvider = Provider.autoDispose<FrameFeedStatus>((ref) {
  return ref.watch(dogIdentityStatusProvider
      .select((s) => s?.frameFeed ?? const FrameFeedStatus()));
});

/// THE one gate for every piece of Frame Feed UI: true only when the
/// status payload carries `frame_feed_available: true`. False = every
/// screen looks and behaves exactly as it did before this feature.
final frameFeedAvailableProvider = Provider.autoDispose<bool>((ref) {
  return ref.watch(frameFeedStatusProvider.select((s) => s.available));
});

/// "Record trick" is on screen: available and `frame_feed_enabled`.
final frameFeedCanRecordProvider = Provider.autoDispose<bool>((ref) {
  return ref.watch(frameFeedStatusProvider.select((s) => s.canRecord));
});

/// The robot the app is controlling: the same value the treat button's
/// command carries as `device_id` (the WebSocket client's target). Read at
/// call time. A provider so tests can replace it.
final frameFeedDeviceIdProvider = Provider<String? Function()>(
    (ref) => () => ref.read(websocketClientProvider).targetDeviceId);

/// Asks the relay for a fresh status (the counters, and the switch after
/// a change). A provider so tests can replace it.
final frameFeedStatusRefreshProvider = Provider.autoDispose<void Function()>(
    (ref) => () => ref.read(dogIdentityStatusProvider.notifier).refresh());

class FrameFeedSwitchState {
  /// A set_frame_feed call is in flight.
  final bool busy;

  /// The last reply's `frame_feed_enabled`, shown until the next status
  /// arrives. Never stored on the phone, never re-sent.
  final bool? replied;

  /// The last flip failed: refusal reason, or '' for a transport failure.
  /// Null = no failure to show.
  final String? failure;

  const FrameFeedSwitchState({this.busy = false, this.replied, this.failure});

  bool get robotUnreachable =>
      failure == FrameFeedReason.robotOffline ||
      failure == FrameFeedReason.robotTimeout;
}

/// The "Help WIM-Z learn" switch (F8 row 1).
final frameFeedSwitchProvider = StateNotifierProvider.autoDispose<
    FrameFeedSwitchNotifier, FrameFeedSwitchState>((ref) {
  return FrameFeedSwitchNotifier(ref);
});

class FrameFeedSwitchNotifier extends StateNotifier<FrameFeedSwitchState> {
  final Ref _ref;

  FrameFeedSwitchNotifier(this._ref) : super(const FrameFeedSwitchState()) {
    // A newer status wins over the remembered reply.
    _ref.listen<FrameFeedStatus>(frameFeedStatusProvider, (_, __) {
      if (!state.busy && state.replied != null) {
        state = FrameFeedSwitchState(failure: state.failure);
      }
    });
  }

  Future<void> setEnabled(bool enabled) async {
    if (state.busy) return;
    final token = _ref.read(authTokenProvider);
    if (token == null) return;
    state = FrameFeedSwitchState(busy: true, replied: state.replied);
    try {
      final now =
          await _ref.read(frameFeedApiProvider).setEnabled(token, enabled,
              deviceId: _ref.read(frameFeedDeviceIdProvider)());
      if (!mounted) return;
      state = FrameFeedSwitchState(replied: now);
    } on FrameFeedRefusal catch (e) {
      if (!mounted) return;
      connTrace('frame-feed', 'switch → $enabled refused: $e');
      // Back to what the last status said.
      state = FrameFeedSwitchState(failure: e.reason ?? '');
    }
    _ref.read(frameFeedStatusRefreshProvider)();
  }
}

/// The last 8 trick names recorded from this phone, newest first.
final recentTricksProvider =
    StateNotifierProvider<RecentTricksNotifier, List<String>>(
        (ref) => RecentTricksNotifier());

class RecentTricksNotifier extends StateNotifier<List<String>> {
  static const prefsKey = 'frame_feed_recent_tricks';
  static const keep = 8;

  RecentTricksNotifier() : super(const []) {
    _load();
  }

  Future<void> _load() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getStringList(prefsKey);
    // Don't clobber a name added before the load finished.
    if (mounted && saved != null && state.isEmpty) state = saved.take(keep).toList();
  }

  /// To the top; no duplicates (case-insensitive); keep 8.
  Future<void> add(String name) async {
    final n = name.trim();
    if (n.isEmpty) return;
    state = [
      n,
      ...state.where((t) => t.toLowerCase() != n.toLowerCase()),
    ].take(keep).toList();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList(prefsKey, state);
  }
}
