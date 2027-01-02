import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:wimz_app/core/network/websocket_client.dart';
import 'package:wimz_app/core/simulator/sim_websocket_client.dart';
import 'package:wimz_app/core/simulator/simulator_bridge.dart';
import 'package:wimz_app/domain/providers/connection_provider.dart';
import 'package:wimz_app/domain/providers/control_provider.dart';
import 'package:wimz_app/domain/providers/mode_provider.dart';
import 'package:wimz_app/domain/providers/simulator_provider.dart';
import 'package:wimz_app/domain/providers/telemetry_provider.dart';

/// Undo the two encodings the bridge applies, as the page would.
Map<String, dynamic> _decode(String script) {
  final literal =
      RegExp(r'window\.wimzHost\((.*)\)$', dotAll: true).firstMatch(script)![1]!;
  return jsonDecode(jsonDecode(literal) as String) as Map<String, dynamic>;
}

class _NoHttp extends HttpOverrides {
  int clients = 0;
  @override
  HttpClient createHttpClient(SecurityContext? context) {
    clients++;
    return super.createHttpClient(context);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late List<Map<String, dynamic>> sent;
  late SimulatorBridge bridge;
  late SimWebSocketClient client;

  Future<void> settle() => Future<void>.delayed(Duration.zero);

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    sent = [];
    bridge = SimulatorBridge((js) async => sent.add(_decode(js)));
    client = SimWebSocketClient(bridge);
  });
  tearDown(() async {
    client.dispose();
    await bridge.close();
  });

  Future<void> startSession() async {
    bridge.receive('{"t":"ready"}');
    bridge.receive('{"t":"session","env":"apartment","mode":"free"}');
    await settle();
  }

  List<Map<String, dynamic>> commands() =>
      sent.where((m) => m['t'] == 'command').toList();

  test('sends nothing before the page is ready or without a session', () async {
    client.sendMotorCommand(1, 1);
    expect(sent, isEmpty);
    bridge.receive('{"t":"ready"}');
    await settle();
    client.sendMotorCommand(1, 1);
    expect(client.sendCommandWithId('set_mode', 'x'), isFalse);
    expect(sent, isEmpty);
  });

  test('is not the real client and never connects', () async {
    final real = WebSocketClient();
    expect(identical(client, real), isFalse);
    expect(real.state, WsConnectionState.disconnected);
    await client.connect('wss://api.wimzai.com/ws/app', sessionId: 'secret', userId: 'secret');
    await startSession();
    expect(client.state, WsConnectionState.connected);
    expect(real.state, WsConnectionState.disconnected);
    expect(sent.toString(), isNot(contains('secret')));
  });

  test('speaks the robot protocol and keeps account data out', () async {
    await startSession();
    client
      ..sendMotorCommand(0.5, -0.5)
      ..sendServoCommand(10, 5)
      ..sendTreatCommand(dogId: 'real-dog', dogName: 'Real')
      ..sendCallDog(dogId: 'real-dog', dogName: 'Real')
      ..sendForceTrick('sit', dogId: 'real-dog')
      ..sendNightModeOverride('on')
      ..sendAudioMessage('QUJD', 'aac', 900)
      ..sendEmergencyStop();
    expect(commands().map((c) => c['type']), [
      'motor',
      'servo',
      'dispense_treat',
      'call_dog',
      'force_trick',
      'set_night_mode_override',
      'ptt_play',
      'emergency_stop',
    ]);
    expect(commands().first['payload'], {'left': 0.5, 'right': -0.5});
    expect(sent.toString(), isNot(contains('real-dog')));
    expect(sent.toString(), isNot(contains('QUJD')));
  });

  test('drops what the simulator has no business doing', () async {
    await startSession();
    client
      ..requestVideoStream()
      ..sendWebrtcAnswer({'sdp': 'x'})
      ..sendStartUpdate('2027.1')
      ..sendDeleteSchedule('s1')
      ..sendClientClosing()
      ..setTargetDevice('wimz_robot_01');
    expect(commands(), isEmpty);
    expect(client.targetDeviceId, SimWebSocketClient.deviceId);
  });

  test('turns simulator messages into robot events', () async {
    await startSession();
    final events = <WsEvent>[];
    final sub = client.eventStream.listen(events.add);
    expect(client.sendModeCommand('coach', commandId: 'c1'), isTrue);
    bridge
      ..receive('{"t":"ack","id":"c1","ok":true}')
      ..receive('{"t":"ack","id":"unknown","ok":true}')
      ..receive('{"t":"event","name":"treat.dispensed","data":{"left":32}}')
      ..receive('not json')
      ..receive('[1]');
    await settle();
    // `reward` is what the Silent Guardian feed lists.
    expect(events.map((e) => e.type),
        ['command_result', 'treat_dispensed', 'reward']);
    expect(events.first.data,
        containsPair('command', 'set_mode'));
    expect(events.first.data['success'], isTrue);
    expect(events[1].data['remaining'], 32);
    expect(events.last.data['treats_remaining'], 32);
    expect(events.every((e) => e.data['simulated'] == true), isTrue);
    await sub.cancel();
  });

  test('passes on the simulated dogs by name and no other dog', () async {
    await startSession();
    client
      ..sendCallDog(dogId: 'teddy')
      ..sendForceTrick('sit', dogId: 'elsa')
      ..sendPlayVoice('sit', dogId: 'real-dog');
    expect(commands().map((c) => c['payload']), [
      {'dog': 'teddy'},
      {'trick': 'sit', 'dog': 'elsa'},
      {'voice_type': 'sit'},
    ]);
  });

  test('a spell of barking is one feed entry; growls are none', () async {
    await startSession();
    final events = <WsEvent>[];
    final sub = client.eventStream.listen(events.add);
    for (final growl in [true, false, false, false]) {
      bridge.receive('{"t":"event","name":"bark",'
          '"data":{"dog":"bezik","growl":$growl}}');
    }
    await settle();
    expect(events.where((e) => e.type == 'bark'), hasLength(3));
    final feed = events.where((e) => e.type == 'event').toList();
    expect(feed.single.data['event_type'], 'barking');
    expect(feed.single.data['dog_name'], 'Bezik');
    await sub.cancel();
  });

  test('closing the page disconnects; later commands are reported unsent',
      () async {
    await startSession();
    expect(client.state, WsConnectionState.connected);
    bridge.reset();
    await settle();
    expect(client.state, WsConnectionState.disconnected);
    final unsent = <String>[];
    client.onUnsent = (command, _) => unsent.add(command);
    client.sendTreatCommand();
    expect(unsent, ['dispense_treat']);
    expect(commands(), isEmpty);
  });

  test("the app's own controls drive the simulated robot only", () async {
    // A signed-in customer with a paired robot and a steering trim.
    SharedPreferences.setMockInitialValues({
      'auth_email': 'someone@example.com',
      'auth_token': 'real-token',
      'auth_user_id': 'u1',
      'server_host': 'api.wimzai.com',
      'paired_device_id': 'wimz_robot_01',
    });
    final http = _NoHttp();
    HttpOverrides.global = http;
    addTearDown(() => HttpOverrides.global = null);
    final storage = <String>[];
    const channel =
        MethodChannel('plugins.it_nomads.com/flutter_secure_storage');
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(channel, (call) async {
      storage.add(call.method);
      return null;
    });
    addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
    final prefs = await SharedPreferences.getInstance();
    final before = {for (final k in prefs.getKeys()) k: prefs.get(k)};

    await startSession();
    final sim = createSimulatorContainer(client);
    addTearDown(sim.dispose);
    expect(sim.read(connectionProvider).isConnected, isTrue);

    sim.read(motorControlProvider.notifier).setMotorSpeeds(0.4, 0.6);
    sim.read(servoControlProvider.notifier).adjustPan(10);
    await sim.read(treatControlProvider).dispense();
    sim.read(callDogProvider).call();
    sim.read(modeStateProvider);
    sim.read(motorControlProvider.notifier).emergencyStop();
    final sentNow = commands();
    expect(
        sentNow.map((c) => c['type']),
        containsAllInOrder(
            ['motor', 'servo', 'dispense_treat', 'call_dog', 'emergency_stop']));
    expect(sentNow.first['payload'], {'left': 0.4, 'right': 0.6});

    sim.read(telemetryProvider);
    bridge.receive(jsonEncode({
      't': 'state',
      'state': {
        'simulated': true,
        'battery': 81,
        'charging': false,
        'treats_remaining': 30,
        'treats_capacity': 33,
        'mode': 'manual',
        'pan': 0,
        'tilt': 0,
        'night_vision': false,
        'dogs_in_view': ['Elsa'],
      }
    }));
    await Future<void>.delayed(const Duration(milliseconds: 400));
    expect(sim.read(telemetryProvider).battery, 81);
    expect(sim.read(telemetryProvider).treatsRemaining, 30);

    expect(http.clients, 0, reason: 'no HTTP client may be created');
    expect(storage, isEmpty, reason: 'the saved login must not be read');
    expect(WebSocketClient().state, WsConnectionState.disconnected);
    expect({for (final k in prefs.getKeys()) k: prefs.get(k)}, before);
  });

  test('message text cannot break out of the script', () async {
    final scripts = <String>[];
    final b = SimulatorBridge((js) async => scripts.add(js))
      ..receive('{"t":"ready"}');
    b.command('force_trick', {'trick': '");alert(1);//\u2028</script>'});
    // _decode parses the whole argument as one string literal, so this also
    // proves the quote inside it did not end the literal early.
    expect(scripts.single, isNot(contains('\u2028')));
    expect((_decode(scripts.single)['payload'] as Map)['trick'],
        '");alert(1);//\u2028</script>');
    await b.close();
  });
}
