import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/network/websocket_client.dart';

import '../../core/utils/conn_trace.dart';
import '../../data/datasources/dog_identity_api.dart';
import '../../data/models/dog_identity.dart';
import 'auth_provider.dart';
import 'dog_profiles_provider.dart';
import 'robot_state_provider.dart';

/// The Dog Identity part of the relay's status payload for the app
/// (`GET /api/dogs/{dog_id}/status`): flag + override fields. Null until
/// one has been fetched, and always null on the local / AP link, signed
/// out, or with no dog on the account.
///
/// Fetched on start, on a dog / sign-in change, on every `robot_state` or
/// `dog_override` frame, and every 30 s by the override banner on the home
/// screen (which is what has to notice an override nobody announced).
final dogIdentityStatusProvider = StateNotifierProvider.autoDispose<
    DogIdentityStatusNotifier, DogIdentityStatus?>((ref) {
  return DogIdentityStatusNotifier(ref)..refresh();
});

/// Dog Identity v1 (shared contract 1.0, C14): THE one gate for every
/// piece of Dog Identity UI. True only when the relay's status payload
/// carries `dog_identity_enabled: true`. False with no status (local / AP
/// link, signed out, relay flag off) — every screen then looks and
/// behaves exactly as it did before this feature.
final dogIdentityEnabledProvider = Provider.autoDispose<bool>((ref) {
  return ref.watch(dogIdentityStatusProvider.select((s) => s?.enabled ?? false));
});

class DogIdentityStatusNotifier extends StateNotifier<DogIdentityStatus?> {
  final Ref _ref;
  StreamSubscription<WsEvent>? _wsSub;
  int _generation = 0;

  DogIdentityStatusNotifier(this._ref) : super(null) {
    _wsSub = _ref.read(websocketClientProvider).eventStream.listen((e) {
      final record = e.data['event'];
      final type = e.type == 'event' && record is Map
          ? record['type']?.toString()
          : e.type;
      if (type == 'robot_state' || type == 'dog_override') refresh();
    });
    _ref.listen<String?>(authTokenProvider, (_, __) => refresh());
    _ref.listen<bool>(isLocalRobotLinkProvider, (_, __) => refresh());
    _ref.listen<String?>(_statusDogIdProvider, (_, __) => refresh());
  }

  /// Errors keep the last status; a context with no relay status clears it.
  Future<void> refresh() async {
    final gen = ++_generation;
    final token = _ref.read(authTokenProvider);
    final dogId = _ref.read(_statusDogIdProvider);
    if (token == null || dogId == null || _ref.read(isLocalRobotLinkProvider)) {
      if (state != null) state = null;
      return;
    }
    final status =
        await _ref.read(dogIdentityApiProvider).getStatus(token, dogId);
    if (!mounted || gen != _generation || status == null) return;
    if (status.toString() != state?.toString()) {
      connTrace('identity-status', 'dog=$dogId $status');
    }
    state = status;
  }

  @override
  void dispose() {
    _wsSub?.cancel();
    super.dispose();
  }
}

/// The dog whose status endpoint is asked: the app's selected dog, else
/// the first dog on the account. Null with no dogs (nothing to ask).
final _statusDogIdProvider = Provider.autoDispose<String?>((ref) {
  final selected = ref.watch(selectedDogProvider)?.id;
  if (selected != null) return selected;
  final dogs = ref.watch(dogProfilesProvider);
  return dogs.isEmpty ? null : dogs.first.id;
});

class DogIdentityState {
  final DogIdentity? identity;
  final bool loading;

  /// The last load failed (nothing to show yet).
  final bool loadFailed;
  const DogIdentityState({
    this.identity,
    this.loading = false,
    this.loadFailed = false,
  });
}

/// One dog's identity card (C6), loaded with C15 row 1.
final dogIdentityProvider = StateNotifierProvider.autoDispose
    .family<DogIdentityNotifier, DogIdentityState, String>((ref, dogId) {
  return DogIdentityNotifier(ref, dogId)..load();
});

class DogIdentityNotifier extends StateNotifier<DogIdentityState> {
  final Ref _ref;
  final String dogId;
  DogIdentityNotifier(this._ref, this.dogId) : super(const DogIdentityState());

  String? get _token => _ref.read(authTokenProvider);
  DogIdentityApi get _api => _ref.read(dogIdentityApiProvider);

  Future<void> load() async {
    final token = _token;
    if (token == null) return;
    state = DogIdentityState(identity: state.identity, loading: true);
    try {
      final id = await _api.getIdentity(token, dogId);
      if (!mounted) return;
      state = DogIdentityState(identity: id);
    } on IdentityRefusal catch (e) {
      connTrace('identity', 'load dog=$dogId → $e');
      if (!mounted) return;
      state = DogIdentityState(identity: state.identity, loadFailed: true);
    }
  }

  /// C15 row 2. Throws [IdentityRefusal].
  Future<void> saveMarks(String marksOwner) async {
    final token = _token;
    if (token == null) throw const IdentityRefusal(null, 'not signed in');
    final id = await _api.putMarks(token, dogId, marksOwner);
    if (mounted) state = DogIdentityState(identity: id);
  }

  /// C15 row 3. Throws [IdentityRefusal] (`reference_limit` at 6).
  Future<void> addReference(String jpegPath) async {
    final token = _token;
    if (token == null) throw const IdentityRefusal(null, 'not signed in');
    final ref = await _api.addReference(token, dogId, jpegPath);
    final cur = state.identity;
    if (!mounted || cur == null) return;
    state = DogIdentityState(
        identity: cur.copyWith(references: [...cur.references, ref]));
  }

  /// C15 row 4. Throws [IdentityRefusal].
  Future<void> confirmReference(String refId) async {
    final token = _token;
    if (token == null) throw const IdentityRefusal(null, 'not signed in');
    final ref = await _api.confirmReference(token, dogId, refId);
    final cur = state.identity;
    if (!mounted || cur == null) return;
    state = DogIdentityState(
        identity: cur.copyWith(references: [
      for (final r in cur.references) r.refId == refId ? ref : r,
    ]));
  }

  /// C15 row 5. Throws [IdentityRefusal].
  Future<void> removeReference(String refId) async {
    final token = _token;
    if (token == null) throw const IdentityRefusal(null, 'not signed in');
    await _api.deleteReference(token, dogId, refId);
    final cur = state.identity;
    if (!mounted || cur == null) return;
    state = DogIdentityState(
        identity: cur.copyWith(references: [
      for (final r in cur.references)
        if (r.refId != refId) r,
    ]));
  }
}
