/// Dog Identity v1 (shared contract 1.0, 2026-12-01).
///
/// Wire names are fixed by the contract (C3, C5, C6, C15); do not rename
/// or alias them. Everything here parses leniently: a missing or unknown
/// value is treated as absent, never thrown on.
library;

import 'frame_feed.dart';

String? _str(dynamic v) {
  if (v == null) return null;
  final s = v.toString();
  return s.isEmpty ? null : s;
}

int? _int(dynamic v) => v is num ? v.toInt() : int.tryParse('${v ?? ''}');
double? _num(dynamic v) =>
    v is num ? v.toDouble() : double.tryParse('${v ?? ''}');

/// C5 `outcome` / `eaten_outcome`.
enum EatenOutcome {
  eaten('eaten'),
  eatenUnknownDog('eaten_unknown_dog'),
  notEaten('not_eaten'),
  cantTell('cant_tell');

  final String wire;
  const EatenOutcome(this.wire);

  /// Null for an unknown / absent value (APP1: treated as absent).
  static EatenOutcome? tryParse(dynamic v) {
    final s = v?.toString();
    for (final o in values) {
      if (o.wire == s) return o;
    }
    return null;
  }
}

/// C1 `active_dog_source` values the app knows.
const kActiveDogSources = {'override', 'session', 'owner_selected', 'none'};

/// The Dog Identity part of the relay's status payload for the app
/// (`GET /api/dogs/{dog_id}/status`): the feature flag (C14) and the 7
/// override / active-dog fields (C3). With the relay flag off none of
/// these fields appear, and everything here is false / null.
class DogIdentityStatus {
  /// True only when the relay flag is on AND the robot last reported the
  /// feature on. Absent means false.
  final bool enabled;
  final String? overrideId;
  final String? overrideDogId;
  final DateTime? overrideExpiresAt;

  /// `assistant:<client name>`.
  final String? overrideSetBy;
  final String? overrideReason;
  final String? activeDogId;

  /// override | session | owner_selected | none. An unknown value is
  /// treated as absent (null).
  final String? activeDogSource;

  /// Frame Feed v1 (F5) fields of the same status payload.
  final FrameFeedStatus frameFeed;

  const DogIdentityStatus({
    this.enabled = false,
    this.overrideId,
    this.overrideDogId,
    this.overrideExpiresAt,
    this.overrideSetBy,
    this.overrideReason,
    this.activeDogId,
    this.activeDogSource,
    this.frameFeed = const FrameFeedStatus(),
  });

  static DogIdentityStatus? tryParse(dynamic j) {
    if (j is! Map) return null;
    final source = _str(j['active_dog_source']);
    return DogIdentityStatus(
      enabled: j['dog_identity_enabled'] == true,
      overrideId: _str(j['override_id']),
      overrideDogId: _str(j['override_dog_id']),
      overrideExpiresAt: DateTime.tryParse(_str(j['override_expires_at']) ?? ''),
      overrideSetBy: _str(j['override_set_by']),
      overrideReason: _str(j['override_reason']),
      activeDogId: _str(j['active_dog_id']),
      activeDogSource: kActiveDogSources.contains(source) ? source : null,
      frameFeed: FrameFeedStatus.parse(j),
    );
  }

  /// The assistant's client name: the text after `assistant:` in
  /// [overrideSetBy] (the whole value when it has no such prefix).
  String? get overrideSetByName {
    final v = overrideSetBy;
    if (v == null) return null;
    const prefix = 'assistant:';
    final name = v.startsWith(prefix) ? v.substring(prefix.length) : v;
    return name.isEmpty ? null : name;
  }

  /// True while an override is in force by the PHONE's clock at [now].
  bool hasLiveOverride(DateTime now) =>
      overrideDogId != null &&
      overrideExpiresAt != null &&
      now.isBefore(overrideExpiresAt!);

  @override
  String toString() => 'identity=${enabled ? 'on' : 'off'} '
      'override=$overrideDogId until=${overrideExpiresAt?.toIso8601String()} '
      'active=$activeDogId/$activeDogSource $frameFeed';
}

/// The 7 fields every read path adds to a treat event (C5).
class TreatReview {
  final String? intendedForDogId;
  final EatenOutcome? eatenOutcome;
  final String? eatenByDogId;
  final double? eatenConfidence;

  /// `assistant` | `owner` (anything else kept as-is, shown as neither).
  final String? eatenSource;
  final String? effectiveDogId;

  /// Absent means 0.
  final int photoCount;

  const TreatReview({
    this.intendedForDogId,
    this.eatenOutcome,
    this.eatenByDogId,
    this.eatenConfidence,
    this.eatenSource,
    this.effectiveDogId,
    this.photoCount = 0,
  });

  static const _keys = [
    'intended_for_dog_id',
    'eaten_outcome',
    'eaten_by_dog_id',
    'eaten_confidence',
    'eaten_source',
    'effective_dog_id',
    'photo_count',
  ];

  /// Null when [j] carries none of the 7 fields (an old relay, or the
  /// flag is off there).
  static TreatReview? tryParse(Map<dynamic, dynamic>? j) {
    if (j == null || !_keys.any(j.containsKey)) return null;
    return TreatReview(
      intendedForDogId: _str(j['intended_for_dog_id']),
      eatenOutcome: EatenOutcome.tryParse(j['eaten_outcome']),
      eatenByDogId: _str(j['eaten_by_dog_id']),
      eatenConfidence: _num(j['eaten_confidence']),
      eatenSource: _str(j['eaten_source']),
      effectiveDogId: _str(j['effective_dog_id']),
      photoCount: _int(j['photo_count']) ?? 0,
    );
  }

  /// From an event record: the fields at its top level, else under `data`.
  static TreatReview? fromEvent(Map<String, dynamic> e) =>
      tryParse(e) ?? (e['data'] is Map ? tryParse(e['data'] as Map) : null);

  Map<String, dynamic> toJson() => {
        'intended_for_dog_id': intendedForDogId,
        'eaten_outcome': eatenOutcome?.wire,
        'eaten_by_dog_id': eatenByDogId,
        'eaten_confidence': eatenConfidence,
        'eaten_source': eatenSource,
        'effective_dog_id': effectiveDogId,
        'photo_count': photoCount,
      };
}

/// One reference photo of a dog (C6).
class DogReference {
  final String refId;
  final String? photoId;
  final String? url;
  final String? camera; // phone | robot
  final bool? irMode;
  final String? addedBy; // owner | assistant:<client name>
  final bool ownerConfirmed;
  final DateTime? createdAt;

  const DogReference({
    required this.refId,
    this.photoId,
    this.url,
    this.camera,
    this.irMode,
    this.addedBy,
    this.ownerConfirmed = false,
    this.createdAt,
  });

  static DogReference? tryParse(Map<dynamic, dynamic> j) {
    final id = _str(j['ref_id']);
    if (id == null) return null;
    return DogReference(
      refId: id,
      photoId: _str(j['photo_id']),
      url: _str(j['url']),
      camera: _str(j['camera']),
      irMode: j['ir_mode'] is bool ? j['ir_mode'] as bool : null,
      addedBy: _str(j['added_by']),
      ownerConfirmed: j['owner_confirmed'] == true,
      createdAt: DateTime.tryParse(_str(j['created_at']) ?? ''),
    );
  }

  DogReference confirmed() => DogReference(
        refId: refId,
        photoId: photoId,
        url: url,
        camera: camera,
        irMode: irMode,
        addedBy: addedBy,
        ownerConfirmed: true,
        createdAt: createdAt,
      );
}

/// The identity card of one dog (C6, C15 identity object).
class DogIdentity {
  static const int marksMaxChars = 500; // MARKS_MAX_CHARS
  static const int referenceMax = 6; // REFERENCE_MAX_PER_DOG

  final String dogId;
  final String marksOwner;
  final String marksAssistant;
  final bool nameCallRecorded;
  final List<DogReference> references;

  const DogIdentity({
    required this.dogId,
    this.marksOwner = '',
    this.marksAssistant = '',
    this.nameCallRecorded = false,
    this.references = const [],
  });

  static DogIdentity? tryParse(dynamic j, {String? dogId}) {
    if (j is! Map) return null;
    final id = _str(j['dog_id']) ?? dogId;
    if (id == null) return null;
    final refs = j['references'];
    return DogIdentity(
      dogId: id,
      marksOwner: j['marks_owner']?.toString() ?? '',
      marksAssistant: j['marks_assistant']?.toString() ?? '',
      nameCallRecorded: j['name_call_recorded'] == true,
      references: [
        if (refs is List)
          for (final r in refs)
            if (r is Map)
              if (DogReference.tryParse(r) case final ref?) ref,
      ],
    );
  }

  DogIdentity copyWith({
    String? marksOwner,
    bool? nameCallRecorded,
    List<DogReference>? references,
  }) =>
      DogIdentity(
        dogId: dogId,
        marksOwner: marksOwner ?? this.marksOwner,
        marksAssistant: marksAssistant,
        nameCallRecorded: nameCallRecorded ?? this.nameCallRecorded,
        references: references ?? this.references,
      );
}

/// One evidence still of a treat (C4, C15 evidence object).
class EvidenceStill {
  final int photoIndex;
  final String? photoId;
  final String? url;
  final int? offsetMs;
  final int? lightLevel;
  final bool? irMode;

  const EvidenceStill({
    required this.photoIndex,
    this.photoId,
    this.url,
    this.offsetMs,
    this.lightLevel,
    this.irMode,
  });

  static EvidenceStill? tryParse(Map<dynamic, dynamic> j) {
    final i = _int(j['photo_index']);
    if (i == null) return null;
    return EvidenceStill(
      photoIndex: i,
      photoId: _str(j['photo_id']),
      url: _str(j['url']),
      offsetMs: _int(j['offset_ms']),
      lightLevel: _int(j['light_level']),
      irMode: j['ir_mode'] is bool ? j['ir_mode'] as bool : null,
    );
  }
}

/// C15 row 6. `attribution` is the chosen row, null when there is none.
class TreatEvidence {
  final String eventId;
  final String? intendedForDogId;

  /// In `photo_index` order.
  final List<EvidenceStill> stills;
  final EatenOutcome? eatenOutcome;
  final String? eatenByDogId;
  final String? eatenSource;

  const TreatEvidence({
    required this.eventId,
    this.intendedForDogId,
    this.stills = const [],
    this.eatenOutcome,
    this.eatenByDogId,
    this.eatenSource,
  });

  static TreatEvidence? tryParse(dynamic j, {required String eventId}) {
    if (j is! Map) return null;
    final raw = j['stills'];
    final stills = <EvidenceStill>[
      if (raw is List)
        for (final s in raw)
          if (s is Map)
            if (EvidenceStill.tryParse(s) case final still?) still,
    ]..sort((a, b) => a.photoIndex.compareTo(b.photoIndex));
    final a = j['attribution'] is Map ? j['attribution'] as Map : const {};
    return TreatEvidence(
      eventId: _str(j['event_id']) ?? eventId,
      intendedForDogId: _str(j['intended_for_dog_id']),
      stills: stills,
      eatenOutcome: EatenOutcome.tryParse(a['eaten_outcome']),
      eatenByDogId: _str(a['eaten_by_dog_id']),
      eatenSource: _str(a['eaten_source']),
    );
  }
}

/// A C12 refusal (`refused = true` plus `reason`), or a transport failure
/// (`reason` null).
class IdentityRefusal implements Exception {
  final String? reason;
  final String message;
  const IdentityRefusal(this.reason, this.message);

  @override
  String toString() => reason ?? message;
}
