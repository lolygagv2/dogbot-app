// Dog Identity v1 test fixtures: the JSON shapes of the shared contract
// (version 1.0, 2026-12-01), used until the live relay serves them.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:wimz_app/core/network/websocket_client.dart';
import 'package:wimz_app/data/datasources/dog_identity_api.dart';
import 'package:wimz_app/data/models/dog_identity.dart';
import 'package:wimz_app/data/models/dog_profile.dart';
import 'package:wimz_app/domain/providers/auth_provider.dart';
import 'package:wimz_app/domain/providers/dog_identity_provider.dart';
import 'package:wimz_app/domain/providers/dog_profiles_provider.dart';
import 'package:wimz_app/domain/providers/robot_state_provider.dart';
import 'package:wimz_app/domain/providers/settings_provider.dart';
import 'package:wimz_app/l10n/l10n.dart';
import 'package:wimz_app/theme/wimz_theme.dart';

const elsa =
    DogProfile(id: '019f58ad-03c9-7aff-adae-b697fb058ffc', name: 'Elsa');
const bezik =
    DogProfile(id: '01a183fe-0169-7d8b-ac62-5d58727473bf', name: 'Bezik');
const device = 'wimz_robot_05';

/// `GET /api/dogs/{dog_id}/status` with an override for Bezik (C3). With
/// the relay flag off none of the Dog Identity fields would appear;
/// `enabled: false` here keeps the override fields to prove the gate.
Map<String, dynamic> statusFixture({
  required bool enabled,
  DateTime? expiresAt,
  int version = 1,
  bool withOverride = true,
}) =>
    {
      'device_id': device,
      'robot_online': true,
      'mode': 'idle',
      'asleep': false,
      'selected_dog_id': elsa.id,
      'selected_dog_applied': true,
      'session_dog_id': null,
      'state_version': version,
      'updated_at': '2026-12-01T20:00:00.000Z',
      'source': 'robot',
      'reason': null,
      if (enabled) 'dog_identity_enabled': true,
      'override_id': withOverride ? '019b0000-0000-7000-8000-000000000001' : null,
      'override_dog_id': withOverride ? bezik.id : null,
      'override_expires_at':
          withOverride ? expiresAt!.toUtc().toIso8601String() : null,
      'override_set_by': withOverride ? 'assistant:Claude' : null,
      'override_reason': withOverride ? 'Bezik ate the last 3 treats' : null,
      'active_dog_id': withOverride ? bezik.id : elsa.id,
      'active_dog_source': withOverride ? 'override' : 'owner_selected',
    };

/// C5: a treat intended for Elsa that an assistant says Bezik ate.
Map<String, dynamic> treatFixture({int photoCount = 3}) => {
      'event_id': 'evt-treat-1',
      'type': 'treat',
      'dog_id': elsa.id,
      'ts': '2026-12-01T19:30:00.000Z',
      'data': {'id_method': 'owner_selected', 'evidence_id': 'ev-1'},
      'intended_for_dog_id': elsa.id,
      'eaten_outcome': 'eaten',
      'eaten_by_dog_id': bezik.id,
      'eaten_confidence': 0.92,
      'eaten_source': 'assistant',
      'effective_dog_id': bezik.id,
      'photo_count': photoCount,
    };

/// C15 evidence object.
Map<String, dynamic> evidenceFixture({int stills = 3}) => {
      'event_id': 'evt-treat-1',
      'intended_for_dog_id': elsa.id,
      'stills': [
        // Deliberately out of order: the app sorts by photo_index.
        for (final i in [2, 0, 1].where((i) => i < stills))
          {
            'photo_index': i,
            'photo_id': 'photo-$i',
            'url': '/api/photos/photo-$i',
            'offset_ms': const [12, 2004, 5010][i],
            'light_level': 88,
            'ir_mode': false,
          },
      ],
      'attribution': stills == 0
          ? null
          : {
              'eaten_outcome': 'eaten',
              'eaten_by_dog_id': bezik.id,
              'eaten_confidence': 0.92,
              'eaten_source': 'assistant',
              'client_name': 'Claude',
              'note': '',
            },
    };

/// C15 identity object.
Map<String, dynamic> identityFixture({
  String marksOwner = '',
  String marksAssistant = '',
  bool nameCallRecorded = false,
  List<Map<String, dynamic>> references = const [],
}) =>
    {
      'dog_id': bezik.id,
      'marks_owner': marksOwner,
      'marks_assistant': marksAssistant,
      'name_call_recorded': nameCallRecorded,
      'references': references,
    };

Map<String, dynamic> referenceFixture(String refId,
        {bool ownerConfirmed = true}) =>
    {
      'ref_id': refId,
      'photo_id': 'photo-$refId',
      'url': '/api/photos/photo-$refId',
      'camera': ownerConfirmed ? 'phone' : 'robot',
      'ir_mode': null,
      'added_by': ownerConfirmed ? 'owner' : 'assistant:Claude',
      'owner_confirmed': ownerConfirmed,
      'created_at': '2026-12-01T20:40:00.000Z',
    };

/// The relay, answered from fixtures. Records what the app sent.
class FakeIdentityApi extends DogIdentityApi {
  FakeIdentityApi() : super(Dio());

  Map<String, dynamic>? status;
  Map<String, dynamic> identity = identityFixture();
  Map<String, dynamic>? evidence = evidenceFixture();
  IdentityRefusal? clearRefusal;
  bool cleared = true;
  final calls = <String>[];
  Map<String, dynamic>? lastAttribution;
  String? lastMarks;

  @override
  Future<DogIdentityStatus?> getStatus(String token, String dogId) async =>
      DogIdentityStatus.tryParse(status);

  @override
  Future<DogIdentity> getIdentity(String token, String dogId) async {
    calls.add('GET identity');
    return DogIdentity.tryParse(identity, dogId: dogId)!;
  }

  @override
  Future<DogIdentity> putMarks(
      String token, String dogId, String marksOwner) async {
    calls.add('PUT marks');
    lastMarks = marksOwner;
    identity = {...identity, 'marks_owner': marksOwner};
    return DogIdentity.tryParse(identity, dogId: dogId)!;
  }

  @override
  Future<DogReference> confirmReference(
      String token, String dogId, String refId) async {
    calls.add('POST confirm $refId');
    return DogReference.tryParse(referenceFixture(refId))!;
  }

  @override
  Future<void> deleteReference(
      String token, String dogId, String refId) async {
    calls.add('DELETE $refId');
  }

  @override
  Future<TreatEvidence> getEvidence(String token, String eventId) async {
    calls.add('GET evidence $eventId');
    return TreatEvidence.tryParse(evidence, eventId: eventId)!;
  }

  @override
  Future<TreatReview> postAttribution(String token, String eventId,
      {required EatenOutcome outcome, String? eatenByDogId}) async {
    calls.add('POST attribution $eventId');
    lastAttribution = {
      'outcome': outcome.wire,
      'eaten_by_dog_id': eatenByDogId,
    };
    // C5: an owner row is the chosen row, confidence 1.0.
    final effective = switch (outcome) {
      EatenOutcome.eaten => eatenByDogId,
      EatenOutcome.cantTell => elsa.id,
      _ => null,
    };
    return TreatReview.fromEvent({
      ...treatFixture(),
      'eaten_outcome': outcome.wire,
      'eaten_by_dog_id': eatenByDogId,
      'eaten_confidence': 1.0,
      'eaten_source': 'owner',
      'effective_dog_id': effective,
    })!;
  }

  @override
  Future<bool> clearOverride(String token) async {
    calls.add('POST override/clear');
    if (clearRefusal != null) throw clearRefusal!;
    return cleared;
  }
}

FakeIdentityApi? _api;
ProviderContainer? _container;

/// A signed-in cloud session with Elsa and Bezik on the account.
Future<ProviderContainer> startContainer(FakeIdentityApi api) async {
  _api = api;
  SharedPreferences.setMockInitialValues({
    'dog_profiles_anonymous': jsonEncode([elsa.toJson(), bezik.toJson()]),
    'selected_dog_anonymous': elsa.id,
  });
  final client = WebSocketClient.instance;
  client.debugResetForTest();
  client.setTargetDevice(device);
  final container = ProviderContainer(overrides: [
    authTokenProvider.overrideWithValue('test-token'),
    dogIdentityApiProvider.overrideWithValue(api),
  ]);
  container.read(settingsProvider);
  container.read(robotStateProvider);
  container.read(dogProfilesProvider);
  _container = container;
  return container;
}

/// The relay now answers the status endpoint with [status]; the app
/// fetches it again.
void sendStatus(Map<String, dynamic> status) {
  _api!.status = status;
  _container!.invalidate(dogIdentityStatusProvider);
}

Widget app(ProviderContainer container, Widget child, {bool bare = false}) =>
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        theme: WimzTheme.light,
        locale: const Locale('en'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: bare ? child : Scaffold(body: child),
      ),
    );
