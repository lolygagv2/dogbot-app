import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/utils/conn_trace.dart';
import '../../data/datasources/dog_settings_api.dart';
import '../../l10n/l10n.dart';
import 'auth_provider.dart';
import 'dog_profiles_provider.dart';
import 'l10n_provider.dart';
import 'settings_provider.dart';

/// Relay `auto_checks` setting value: what WIM-Z does without being asked.
/// Both off by default. [raw] is the whole relay object, kept so fields this
/// build doesn't know are sent back unchanged.
class AutoChecks {
  static const kSgPhoto = 'sg_photo';
  static const kSoundAlerts = 'sound_alerts';

  final Map<String, dynamic> raw;
  const AutoChecks([this.raw = const {}]);

  /// A photo is taken (and analyzed by Claude) when Silent Guardian starts.
  bool get sgPhoto => raw[kSgPhoto] == true;

  /// Push when the robot hears an unusual sound.
  bool get soundAlerts => raw[kSoundAlerts] == true;

  AutoChecks withField(String field, bool on) =>
      AutoChecks({...raw, field: on});

  /// The whole object, as PUT back to the relay.
  Map<String, dynamic> toJson() =>
      {kSgPhoto: sgPhoto, kSoundAlerts: soundAlerts, ...raw};
}

class AutoChecksState {
  final AutoChecks value;
  final bool loaded;
  final bool loading;
  final bool saving;
  final String? error;

  /// Relay has no `auto_checks` setting (404).
  final bool unsupported;
  final String? dogId;

  const AutoChecksState({
    this.value = const AutoChecks(),
    this.loaded = false,
    this.loading = false,
    this.saving = false,
    this.error,
    this.unsupported = false,
    this.dogId,
  });

  AutoChecksState copyWith({
    AutoChecks? value,
    bool? loaded,
    bool? loading,
    bool? saving,
    String? error,
    bool clearError = false,
  }) =>
      AutoChecksState(
        value: value ?? this.value,
        loaded: loaded ?? this.loaded,
        loading: loading ?? this.loading,
        saving: saving ?? this.saving,
        error: clearError ? null : (error ?? this.error),
        unsupported: unsupported,
        dogId: dogId,
      );
}

/// "WIM-Z checks in by itself" — GET/PUT
/// `/api/dogs/{dog}/settings/auto_checks`. The selected dog is only the
/// address: the relay applies the value to all the owner's dogs. A change
/// reads the object again, sets the one field, and PUTs the whole object
/// back as `{"value": {...}}`. Cloud only.
final autoChecksProvider =
    StateNotifierProvider<AutoChecksNotifier, AutoChecksState>(
        (ref) => AutoChecksNotifier(ref));

class AutoChecksNotifier extends StateNotifier<AutoChecksState> {
  static const key = 'auto_checks';
  final Ref _ref;

  AutoChecksNotifier(this._ref) : super(const AutoChecksState()) {
    // Owner-wide, so another dog shows the same value; reload only when
    // there was no dog to ask through before.
    _ref.listen<String?>(selectedDogProvider.select((d) => d?.id), (prev, next) {
      if (next != null && (prev == null || !state.loaded)) load();
    });
  }

  AppLocalizations get _l => _ref.read(l10nProvider);
  String? get _token => _ref.read(settingsProvider).localModeEnabled
      ? null
      : _ref.read(authProvider).token;
  String? get _dogId => _ref.read(selectedDogProvider)?.id;

  Future<void> load() async {
    final token = _token, dogId = _dogId;
    if (token == null || dogId == null) {
      state = AutoChecksState(dogId: dogId);
      return;
    }
    state = AutoChecksState(
        dogId: dogId, value: state.value, loaded: state.loaded, loading: true);
    final r = await _ref.read(dogSettingsApiProvider).get(token, dogId, key);
    if (!mounted) return;
    if (r.row != null) {
      state = AutoChecksState(
          dogId: dogId, value: AutoChecks(r.row!.value), loaded: true);
    } else if (r.unsupported) {
      state = AutoChecksState(dogId: dogId, unsupported: true);
    } else {
      state = state.copyWith(loading: false, error: r.error);
    }
  }

  Future<void> setSgPhoto(bool on) => _set(AutoChecks.kSgPhoto, on);
  Future<void> setSoundAlerts(bool on) => _set(AutoChecks.kSoundAlerts, on);

  Future<void> _set(String field, bool on) async {
    final token = _token, dogId = _dogId ?? state.dogId;
    if (token == null || dogId == null || state.saving) return;
    final before = state.value;
    state = state.copyWith(
        value: before.withField(field, on), saving: true, clearError: true);
    final api = _ref.read(dogSettingsApiProvider);

    // Read first so the PUT carries the relay's current object (the other
    // switch may have been changed from another phone or by an assistant).
    final cur = await api.get(token, dogId, key);
    if (!mounted) return;
    final base = cur.row != null ? AutoChecks(cur.row!.value) : before;
    final next = base.withField(field, on);
    final r = cur.unsupported
        ? cur
        : await api.put(token, dogId, key, next.toJson());
    if (!mounted) return;
    if (r.row != null) {
      // An empty echo would read as "both off": trust what was sent then.
      final echoed = r.row!.value;
      state = state.copyWith(
        value: echoed.isEmpty ? next : AutoChecks(echoed),
        saving: false,
        loaded: true,
      );
      connTrace('auto-checks', 'saved ${next.toJson()}');
      return;
    }
    connTrace('auto-checks', 'save failed $field=$on: ${r.error ?? 'unsupported'}');
    state = state.copyWith(
      value: before,
      saving: false,
      error: _l.autoChecksErrSave(r.error ?? '404'),
    );
  }
}
