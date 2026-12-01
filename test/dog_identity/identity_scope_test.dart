// APP5 acceptance: T13 (relay 2026-12-01: PUT …/ai/connectors/{id}/scopes).
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:wimz_app/core/network/websocket_client.dart';
import 'package:wimz_app/data/datasources/ai_connect_api.dart';
import 'package:wimz_app/data/models/ai_connection.dart';
import 'package:wimz_app/domain/providers/ai_connect_provider.dart';
import 'package:wimz_app/domain/providers/dog_profiles_provider.dart';
import 'package:wimz_app/domain/providers/settings_provider.dart';

import 'fixtures.dart';

/// The relay's connector list, kept across "app restarts".
class _FakeRelay extends AiConnectApi {
  _FakeRelay() : super(Dio());

  final assistants = <String, List<String>>{
    'client-claude': ['read', 'photos', 'camera'],
    'client-chatgpt': ['read', 'missions'],
  };
  final puts = <(String, List<String>)>[];
  bool fail = false;

  Map<String, dynamic> _entry(String id) => {
        'client_id': id,
        'client_name': id == 'client-claude' ? 'Claude' : 'ChatGPT',
        'scopes': assistants[id],
      };

  @override
  Future<Map<String, dynamic>> getConnectors(String token, String dogId) async =>
      {'assistants': [for (final id in assistants.keys) _entry(id)]};

  @override
  Future<List<AiAuditEntry>> getAudit(String token, String dogId,
          {int limit = 50}) async =>
      const [];

  @override
  Future<AiAssistant?> setScopes(String token, String dogId, String clientId,
      List<String> scopes) async {
    puts.add((clientId, scopes));
    if (fail) return null;
    assistants[clientId] = scopes;
    return AiAssistant.fromJson(_entry(clientId));
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  Future<ProviderContainer> launch(_FakeRelay relay) async {
    SharedPreferences.setMockInitialValues({
      'dog_profiles_anonymous': jsonEncode([elsa.toJson(), bezik.toJson()]),
      'selected_dog_anonymous': elsa.id,
    });
    WebSocketClient.instance.debugResetForTest();
    final c = ProviderContainer(overrides: [
      aiConnectApiProvider.overrideWithValue(relay),
    ]);
    c.read(settingsProvider);
    c.read(dogProfilesProvider);
    c.read(selectedDogProvider);
    // The saved selection is restored asynchronously after the profiles.
    for (var i = 0; i < 50 && c.read(selectedDogProvider) == null; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 20));
    }
    return c;
  }

  List<String> scopesOf(ProviderContainer c, String id) =>
      c.read(aiConnectProvider).assistants.firstWhere((a) => a.id == id).scopes;

  test('T13: identity on for one assistant only, and it survives a restart',
      () async {
    final relay = _FakeRelay();
    var c = await launch(relay);
    final n = c.read(aiConnectProvider.notifier);
    n.debugToken = 'test-token';
    await n.load();
    expect(c.read(aiConnectProvider).error, isNull,
        reason: 'dog=${c.read(selectedDogProvider)?.id}');
    expect(scopesOf(c, 'client-claude'), isNot(contains('identity')),
        reason: 'off by default');

    expect(await n.setScope('client-claude', kAiIdentityScope, true), isTrue);
    expect(relay.puts.single.$1, 'client-claude');
    expect(relay.puts.single.$2, ['read', 'photos', 'camera', 'identity']);
    expect(scopesOf(c, 'client-claude'), contains('identity'));
    expect(scopesOf(c, 'client-chatgpt'), ['read', 'missions']);
    c.dispose();

    // App restart: the list comes from the relay again.
    c = await launch(relay);
    final n2 = c.read(aiConnectProvider.notifier)..debugToken = 'test-token';
    await n2.load();
    expect(scopesOf(c, 'client-claude'), contains('identity'));
    expect(scopesOf(c, 'client-chatgpt'), isNot(contains('identity')));

    // And off again sends the full list without it.
    expect(await n2.setScope('client-claude', kAiIdentityScope, false), isTrue);
    expect(relay.puts.last.$1, 'client-claude');
    expect(relay.puts.last.$2, ['read', 'photos', 'camera']);
    c.dispose();
  });

  test('a failed PUT puts the toggle back', () async {
    final relay = _FakeRelay()..fail = true;
    final c = await launch(relay);
    final n = c.read(aiConnectProvider.notifier)..debugToken = 'test-token';
    await n.load();
    expect(await n.setScope('client-claude', kAiIdentityScope, true), isFalse);
    expect(scopesOf(c, 'client-claude'), isNot(contains('identity')));
    c.dispose();
  });
}
