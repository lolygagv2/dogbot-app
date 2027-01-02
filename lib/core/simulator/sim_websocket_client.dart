import 'dart:async';

import '../network/websocket_client.dart';
import 'simulator_bridge.dart';

/// Simulated robot link: the app's [WebSocketClient] interface, backed by the
/// 3D simulator instead of a socket.
///
/// It `implements` the real client rather than extending it, so it owns no
/// socket, URL, token or reconnect logic and there is no code path from here
/// to a real robot or to the relay. Commands the simulator does not know
/// (schedules, uploads, WebRTC signalling, updates) are dropped.
///
/// Use it only through `createSimulatorContainer`, which keeps it away from
/// the providers that serve the real robot.
class SimWebSocketClient implements WebSocketClient {
  SimWebSocketClient(this._bridge) {
    _sub = _bridge.messages.listen(_onMessage);
  }

  static const String deviceId = 'simulator';

  /// The simulated dogs. Any other dog id belongs to the real account and is
  /// not passed on.
  static const Map<String, String> dogs = {
    'bezik': 'Bezik',
    'elsa': 'Elsa',
    'teddy': 'Teddy',
  };

  /// Called for a command sent while no simulator page is running.
  void Function(String command, Map<String, dynamic> data)? onUnsent;

  final SimulatorBridge _bridge;
  late final StreamSubscription<SimulatorMessage> _sub;
  final _states = StreamController<WsConnectionState>.broadcast();
  final _events = StreamController<WsEvent>.broadcast();
  WsConnectionState _state = WsConnectionState.disconnected;
  SimulatedRobotState? _robot;

  SimulatedRobotState? get robot => _robot;
  final Map<String, DateTime> _barkShown = {};

  // ---- state and streams ------------------------------------------------
  @override
  WsConnectionState get state => _state;
  @override
  Stream<WsConnectionState> get stateStream => _states.stream;
  @override
  Stream<WsEvent> get eventStream => _events.stream;
  @override
  String? get targetDeviceId => deviceId;
  @override
  String? get sessionDeviceId => deviceId;
  @override
  String? get sessionId => null;
  @override
  void Function(WsEvent event)? onControllerEvent;
  @override
  void Function(Map<String, dynamic> frame)? debugCommandSink;
  @override
  int get debugWatermark => 0;

  @override
  Stream<Map<String, dynamic>> get webrtcCredentialsStream =>
      const Stream.empty();
  @override
  Stream<Map<String, dynamic>> get webrtcOfferStream => const Stream.empty();
  @override
  Stream<Map<String, dynamic>> get webrtcIceStream => const Stream.empty();
  @override
  Stream<Map<String, dynamic>> get webrtcCloseStream => const Stream.empty();
  @override
  Stream<Map<String, dynamic>> get deviceStatusStream => const Stream.empty();
  @override
  Stream<Map<String, dynamic>> get photoStream => const Stream.empty();
  @override
  Stream<Map<String, dynamic>> get videoStream => const Stream.empty();
  @override
  Stream<String> get rateLimitStream => const Stream.empty();
  @override
  Stream<Map<String, dynamic>> get sessionSupersededStream =>
      const Stream.empty();
  @override
  Stream<WsCloseReason> get closeReasonStream => const Stream.empty();

  // ---- connection: there is nothing to connect to ------------------------
  @override
  Future<void> disconnect() async => _setState(WsConnectionState.disconnected);

  @override
  void dispose() {
    unawaited(_sub.cancel());
    unawaited(_states.close());
    unawaited(_events.close());
  }

  /// Everything else on the interface either returns nothing (and is ignored
  /// here) or is implemented below. `connect` resolves without doing anything.
  @override
  dynamic noSuchMethod(Invocation invocation) {
    if (invocation.memberName == #connect) return Future<void>.value();
    return null;
  }

  void _setState(WsConnectionState s) {
    if (_state == s || _states.isClosed) return;
    _state = s;
    _states.add(s);
  }

  // ---- commands ----------------------------------------------------------
  @override
  void send(Map<String, dynamic> data) {
    if (data['type'] != 'command') return;
    final payload = data['data'];
    _forward(data['command']?.toString() ?? '',
        payload is Map<String, dynamic> ? payload : const {},
        data['command_id']?.toString());
  }

  @override
  void sendCommand(String command, [Map<String, dynamic>? data]) =>
      _forward(command, data ?? const {});

  @override
  bool sendCommandWithId(String command, String commandId,
      [Map<String, dynamic>? data]) {
    if (_state != WsConnectionState.connected) return false;
    _forward(command, data ?? const {}, commandId);
    return true;
  }

  final Map<String, String> _awaiting = {};

  void _forward(String command, Map<String, dynamic> data, [String? id]) {
    if (_state != WsConnectionState.connected) {
      onUnsent?.call(command, data);
      return;
    }
    if (id != null) _awaiting[id] = command;
    _bridge.command(command, data, id);
  }

  @override
  void sendMotorCommand(double left, double right) =>
      sendCommand('motor', {'left': left, 'right': right});
  @override
  void sendEmergencyStop() => sendCommand('emergency_stop');
  @override
  void sendServoCommand(double pan, double tilt) =>
      sendCommand('servo', {'pan': pan, 'tilt': tilt});
  @override
  void sendServoCenter() => sendCommand('servo_center');
  Map<String, dynamic> _dog(String? id) =>
      dogs.containsKey(id) ? {'dog': id} : const {};
  @override
  void sendTreatCommand({String? dogId, String? dogName}) =>
      sendCommand('dispense_treat');
  @override
  void sendCallDog({String? dogId, String? dogName}) => 
      sendCommand('call_dog', _dog(dogId));
  @override
  void sendForceTrick(String trick,
          {String? dogId, String? dogName, bool replace = false}) =>
      sendCommand('force_trick', {'trick': trick, ..._dog(dogId)});
  @override
  void sendPlayVoice(String voiceType, {String? dogId}) =>
      sendCommand('play_voice', {'voice_type': voiceType, ..._dog(dogId)});

  /// The recording itself never leaves the app.
  @override
  void sendAudioMessage(String base64Data, String format, int durationMs) =>
      sendCommand('ptt_play', {'duration_ms': durationMs});
  @override
  void sendAudioCommand(String file) => sendCommand('audio', {'file': file});
  @override
  void sendAudioToggle() => sendCommand('audio_toggle');
  @override
  void sendAudioStop() => sendCommand('audio_stop');
  @override
  void sendTakePhoto({bool withHud = true}) => sendCommand('take_photo');
  @override
  void sendNightModeOverride(String override) =>
      sendCommand('set_night_mode_override', {'override': override});
  @override
  bool sendModeCommand(String mode,
          {required String commandId, String? dogId, String? reason}) =>
      sendCommandWithId('set_mode', commandId, {'mode': mode});
  @override
  bool sendSleepCommand(bool asleep,
          {required String commandId, String? reason}) =>
      sendCommandWithId('set_sleep', commandId, {'asleep': asleep});

  // ---- messages from the simulator, as the events a robot would send -----
  void _emit(String type, Map<String, dynamic> data) {
    if (!_events.isClosed) _events.add(WsEvent(type: type, data: data));
  }

  /// One feed entry per spell of barking, not one per bark.
  void _bark(String? id, {required bool growl}) {
    if (id == null || growl) return;
    _emit('bark', {'simulated': true, 'dog_name': dogs[id] ?? id});
    final now = DateTime.now(), last = _barkShown[id];
    _barkShown[id] = now;
    if (last != null && now.difference(last) < const Duration(seconds: 8)) {
      return;
    }
    _emit('event', {
      'simulated': true,
      'event_type': 'barking',
      'dog_id': id,
      'dog_name': dogs[id] ?? id,
      'details': dogs[id] ?? id,
    });
  }

  /// Readings shown before the page has started.
  void seed() => _emit('status', {
        'simulated': true,
        'battery': 100,
        'treats_remaining': 33,
        'treat_capacity': 33,
      });

  void _onMessage(SimulatorMessage m) {
    final d = m.data;
    switch (m.kind) {
      case 'session':
        _setState(d['env'] == null
            ? WsConnectionState.disconnected
            : WsConnectionState.connected);
      case 'state':
        final r = SimulatedRobotState.tryParse(d['state']);
        if (r == null) return;
        if (_robot?.music != r.music) {
          _emit('audio_state', {'simulated': true, 'playing': r.music});
        }
        _robot = r;
        _emit('status', {
          'simulated': true,
          'battery': r.battery,
          'charging': r.charging,
          'treats_remaining': r.treatsRemaining,
          'treat_capacity': r.treatsCapacity,
          'mode': r.mode,
          'dog_detected': r.dogsInView.isNotEmpty,
          if (r.behavior != null) 'behavior': r.behavior,
        });
      case 'ack':
        final id = d['id']?.toString();
        final command = _awaiting.remove(id);
        if (command == null) return;
        _emit('command_result', {
          'simulated': true,
          'command_id': id,
          'command': command,
          'success': d['ok'] == true,
          if (d['reason'] != null) 'reason': d['reason'].toString(),
        });
      case 'event':
        final e = d['data'] is Map ? d['data'] as Map : const {};
        switch (d['name']) {
          case 'treat.dispensed':
            _emit('treat_dispensed', {'simulated': true, 'remaining': e['left']});
            _emit('reward', {
              'simulated': true,
              'subtype': 'treat_dispensed',
              'treats_remaining': e['left'],
            });
          case 'bark':
            _bark(e['dog']?.toString(), growl: e['growl'] == true);
          case 'mode':
            _emit('mode', {'simulated': true, 'mode': e['mode']});
        }
    }
  }
}
