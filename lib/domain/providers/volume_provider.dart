import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/network/websocket_client.dart';
import '../../core/utils/conn_trace.dart';
import 'control_provider.dart';
import 'telemetry_provider.dart';

/// Volume slider state.
///
/// [level] is the value the slider shows (0-100); `null` until the robot's
/// volume is first known from telemetry. [syncing] is true from a user change
/// until the robot's telemetry confirms it (or a timeout gives up).
class VolumeState {
  final int? level;
  final bool syncing;

  const VolumeState({this.level, this.syncing = false});

  VolumeState copyWith({int? level, bool? syncing}) => VolumeState(
        level: level ?? this.level,
        syncing: syncing ?? this.syncing,
      );
}

final volumeProvider = StateNotifierProvider<VolumeNotifier, VolumeState>(
  (ref) => VolumeNotifier(ref),
);

/// Owns the volume slider value.
///
/// The robot's `VolumeManager` is the single source of truth — it persists
/// across reboots and can change outside the app (the Xbox Share button, an
/// assistant through the relay). Its volume arrives in `status` telemetry
/// every ~5s, and in any volume report the robot or relay sends in between
/// ([_volumeReportTypes]). This notifier reconciles the slider to the
/// reported value, except during the brief window after a user change while
/// waiting for the robot to confirm. There is no hard-coded "last known
/// volume" — the value is only ever the robot's.
class VolumeNotifier extends StateNotifier<VolumeState> {
  final Ref _ref;
  Timer? _syncTimeout;
  StreamSubscription<WsEvent>? _reportSub;

  /// Latest volume the robot or relay reported, from any source.
  int? _reported;

  /// Frames other than status telemetry that carry the robot's system
  /// volume: a dedicated report under either name. (`audio_state` is left
  /// out on purpose: it is playback state, and the relay replays a latched
  /// copy of it at connect time.)
  static const _volumeReportTypes = {'audio_volume', 'volume_changed'};

  /// Safety net: if telemetry never confirms a user change, stop showing
  /// "syncing" and trust telemetry again. Longer than the 5s telemetry cycle.
  static const _syncTimeoutDuration = Duration(seconds: 8);

  VolumeNotifier(this._ref) : super(const VolumeState()) {
    // Reconcile the slider whenever the robot reports its volume.
    _ref.listen<int?>(
      telemetryProvider.select((t) => t.volume),
      (_, next) => _reconcile(next),
      fireImmediately: true,
    );
    // Volume changed by someone else (assistant via the relay, controller):
    // follow the report straight away instead of waiting for the next
    // status cycle.
    _reportSub = _ref
        .read(websocketClientProvider)
        .eventStream
        .where((e) => _volumeReportTypes.contains(e.type))
        .listen((e) {
      final v = reportedVolume(e.data);
      if (v == null) return;
      if (v != state.level && !state.syncing) {
        connTrace('volume-report', 'type=${e.type} volume=$v was=${state.level}');
      }
      _reconcile(v);
    });
  }

  /// Volume (0-100) in a report frame: `volume`, or `level` as the alias the
  /// command uses. Looks one level down in `data` too. Null when absent or
  /// out of range.
  static int? reportedVolume(Map<String, dynamic> data) {
    int? pick(Map m) {
      final v = m['volume'] ?? m['level'];
      final n = v is num ? v.round() : int.tryParse('$v');
      return (n == null || n < 0 || n > 100) ? null : n;
    }

    return pick(data) ?? (data['data'] is Map ? pick(data['data'] as Map) : null);
  }

  /// The robot reported its volume. Adopt it — unless we're mid-sync and it
  /// hasn't caught up to the user's change yet.
  void _reconcile(int? robotVolume) {
    if (robotVolume == null) return; // volume unavailable this cycle
    _reported = robotVolume;
    if (state.syncing) {
      if (robotVolume == state.level) {
        // Robot confirmed the user's change.
        _syncTimeout?.cancel();
        state = state.copyWith(syncing: false);
      }
      // else: robot hasn't applied it yet — keep the optimistic value.
      return;
    }
    // Not syncing — telemetry is the truth (covers external changes like
    // the Xbox Share button cycling volume).
    if (robotVolume != state.level) {
      state = state.copyWith(level: robotVolume);
    }
  }

  /// Optimistic update while the user drags the slider — no command sent.
  void preview(int level) {
    state = state.copyWith(level: level.clamp(0, 100));
  }

  /// The user released the slider — send to the robot and await telemetry
  /// confirmation. Idempotent; safe to call on every release.
  void commit(int level) {
    final clamped = level.clamp(0, 100);
    state = VolumeState(level: clamped, syncing: true);
    _ref.read(audioControlProvider).setVolume(clamped);
    _syncTimeout?.cancel();
    _syncTimeout = Timer(_syncTimeoutDuration, () {
      // Gave up waiting for confirmation — the robot's last report is the
      // truth again (it may never have applied the change), so the slider
      // goes back to it instead of staying on a value the robot does not have.
      if (!mounted) return;
      final robot = _reported;
      state = VolumeState(
        level: (robot != null && robot != clamped) ? robot : clamped,
        syncing: false,
      );
    });
  }

  @override
  void dispose() {
    _reportSub?.cancel();
    _syncTimeout?.cancel();
    super.dispose();
  }
}
