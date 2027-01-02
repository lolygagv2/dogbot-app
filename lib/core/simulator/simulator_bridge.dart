import 'dart:async';
import 'dart:convert';

/// Robot readings reported by the simulator page, twice a second at most.
class SimulatedRobotState {
  final int battery;
  final bool charging;
  final int treatsRemaining;
  final int treatsCapacity;
  final String mode;
  final double pan;
  final double tilt;
  final bool nightVision;
  final bool music;
  final List<String> dogsInView;

  /// What the nearest dog in the picture is doing; null without one.
  final String? behavior;

  const SimulatedRobotState({
    required this.battery,
    required this.charging,
    required this.treatsRemaining,
    required this.treatsCapacity,
    required this.mode,
    required this.pan,
    required this.tilt,
    required this.nightVision,
    this.music = false,
    required this.dogsInView,
    this.behavior,
  });

  static SimulatedRobotState? tryParse(Object? v) {
    if (v is! Map) return null;
    int i(String k) => (v[k] is num) ? (v[k] as num).round() : 0;
    double d(String k) => (v[k] is num) ? (v[k] as num).toDouble() : 0;
    final dogs = v['dogs_in_view'];
    return SimulatedRobotState(
      battery: i('battery'),
      charging: v['charging'] == true,
      treatsRemaining: i('treats_remaining'),
      treatsCapacity: i('treats_capacity'),
      mode: v['mode']?.toString() ?? 'manual',
      pan: d('pan'),
      tilt: d('tilt'),
      nightVision: v['night_vision'] == true,
      music: v['music'] == true,
      behavior: v['behavior']?.toString(),
      dogsInView: dogs is List ? [for (final n in dogs) n.toString()] : const [],
    );
  }
}

/// One message from the page. See simulator/src/bridge/bridge.mts for the
/// matching types; `t` is the message kind.
class SimulatorMessage {
  final String kind;
  final Map<String, dynamic> data;
  const SimulatorMessage(this.kind, this.data);

  static SimulatorMessage? tryParse(String raw) {
    if (raw.length > 64 * 1024) return null;
    try {
      final v = jsonDecode(raw);
      if (v is! Map<String, dynamic> || v['t'] is! String) return null;
      return SimulatorMessage(v['t'] as String, v);
    } on FormatException {
      return null;
    }
  }
}

/// Two-way channel with the simulator page. It knows nothing about the
/// WebView, so tests can drive it with plain strings.
class SimulatorBridge {
  SimulatorBridge(this._run);

  /// Runs a script in the page.
  final Future<void> Function(String script) _run;
  final _messages = StreamController<SimulatorMessage>.broadcast();
  bool _ready = false;
  bool _closed = false;

  Stream<SimulatorMessage> get messages => _messages.stream;
  bool get isReady => _ready;

  /// Called for every string the page posts.
  void receive(String raw) {
    if (_closed) return;
    final m = SimulatorMessage.tryParse(raw);
    if (m == null) return;
    if (m.kind == 'ready') _ready = true;
    _messages.add(m);
  }

  /// The page is gone (closed or reloading). Listeners see the session end.
  void reset() {
    if (_ready && !_closed) {
      _messages.add(const SimulatorMessage('session', {'env': null}));
    }
    _ready = false;
  }

  void post(Map<String, dynamic> message) {
    if (!_ready || _closed) return;
    // Encoded twice: the outer pass makes a safe JavaScript string literal.
    // U+2028/2029 are legal in JSON but end a line in older JavaScript.
    final literal = jsonEncode(jsonEncode(message))
        .replaceAll('\u2028', r'\u2028')
        .replaceAll('\u2029', r'\u2029');
    unawaited(_run('window.wimzHost&&window.wimzHost($literal)')
        .catchError((Object _) {}));
  }

  void command(String type, [Map<String, dynamic>? payload, String? id]) =>
      post({
        't': 'command',
        'type': type,
        'payload': payload ?? const <String, dynamic>{},
        if (id != null) 'id': id,
      });

  void lifecycle(bool paused) =>
      post({'t': 'lifecycle', 'state': paused ? 'paused' : 'resumed'});

  void back() => post({'t': 'back'});

  void sound(bool on) => post({'t': 'sound', 'on': on});

  void insets(
          {required double top,
          required double right,
          required double bottom,
          required double left}) =>
      post({
        't': 'insets',
        'top': top,
        'right': right,
        'bottom': bottom,
        'left': left,
      });

  Future<void> close() async {
    _closed = true;
    await _messages.close();
  }
}
