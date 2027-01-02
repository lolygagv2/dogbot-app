import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/network/websocket_client.dart' show WsConnectionState;
import '../../core/simulator/sim_websocket_client.dart';
import '../../core/simulator/simulator_page.dart';
import '../../l10n/l10n.dart';
import 'mode_provider.dart';
import 'simulator_provider.dart';
import 'telemetry_provider.dart';

/// The simulated robot behind the sample-data demo's home screen, or null
/// everywhere else. Only the demo's own container sets it.
final demoRobotProvider = Provider<DemoRobot?>((ref) => null);

/// Makes the page a [DemoRobot] runs in. Tests replace it.
final simulatorPageFactoryProvider =
    Provider<SimulatorPage Function()>((ref) => SimulatorPage.new);

/// A simulated WIM-Z for the demo's home screen: the 3D page as its camera
/// picture, and a separate provider world in which the app's own buttons
/// reach that page instead of a robot.
class DemoRobot extends ChangeNotifier {
  DemoRobot({
    required SimulatorPage page,
    required AppLocalizations Function() l10n,
    required ValueListenable<int> fullScreen,
  })  : _page = page,
        _fullScreen = fullScreen {
    client = SimWebSocketClient(_page.bridge)..onUnsent = _keep;
    container = createSimulatorContainer(client,
        l10n: l10n, extra: [demoRobotProvider.overrideWithValue(this)]);
    container.listen<RobotMode>(
        modeStateProvider.select((s) => s.currentMode), (_, m) => _mode(m));
    container.listen<bool>(
        modeStateProvider.select((s) => s.asleep), (_, __) => _pauseOrResume());
    container.read(telemetryProvider);
    client.seed();
    _link = client.stateStream.listen(_onLink);
    _page.addListener(_onPage);
    _fullScreen.addListener(_onFullScreen);
  }

  final SimulatorPage _page;
  final ValueListenable<int> _fullScreen;
  late final SimWebSocketClient client;
  late final ProviderContainer container;
  late final StreamSubscription<WsConnectionState> _link;

  bool _wanted = false;
  bool _sound = true;
  bool _visible = true;
  bool _foreground = true;
  bool _disposed = false;
  String _language = 'en';
  Color _background = const Color(0xFF000000);
  (String, Map<String, dynamic>)? _kept;

  SimulatorPage get page => _page;
  bool get sound => _sound;

  /// What the picture area shows.
  SimulatorPhase get phase => _page.phase;
  bool get isLive => _page.phase == SimulatorPhase.live;

  void _changed() {
    if (!_disposed) notifyListeners();
  }

  void configure({required String language, required Color background}) {
    _language = language;
    _background = background;
  }

  /// The user's tap on "Connect".
  void connect() {
    _wanted = true;
    if (_fullScreen.value > 0) return;
    unawaited(_page.open({
      'lang': _language,
      'env': 'apartment',
      'mode': 'free',
      'embed': '1',
      if (!_sound) 'mute': '1',
    }, _background));
  }

  void toggleSound() {
    _sound = !_sound;
    _page.bridge.sound(_sound);
    _changed();
  }

  /// A button pressed before the picture was started: start it, then do it.
  void _keep(String command, Map<String, dynamic> data) {
    if (_disposed || _fullScreen.value > 0) return;
    const worth = {
      'dispense_treat', 'call_dog', 'force_trick', 'play_voice', 'ptt_play', //
      'audio_toggle', 'set_mode',
    };
    if (!worth.contains(command)) return;
    // The current mode is sent at every start anyway.
    if (command != 'set_mode') _kept = (command, data);
    if (_page.phase == SimulatorPhase.closed) connect();
  }

  void _onLink(WsConnectionState s) {
    if (s != WsConnectionState.connected) return;
    client.sendCommand('set_mode',
        {'mode': container.read(modeStateProvider).currentMode.value});
    _sendKept();
  }

  void _sendKept() {
    final kept = _kept;
    if (kept == null ||
        !isLive ||
        client.state != WsConnectionState.connected) {
      return;
    }
    _kept = null;
    client.sendCommand(kept.$1, kept.$2);
  }

  void _onPage() {
    if (isLive) {
      _pauseOrResume();
      _sendKept();
    }
    _changed();
  }

  void _mode(RobotMode m) => client.sendCommand('set_mode', {'mode': m.value});

  /// The picture can be seen: false while another tab or screen covers it.
  void setVisible(bool visible) {
    if (_visible == visible) return;
    _visible = visible;
    _pauseOrResume();
  }

  void setForeground(bool foreground) {
    if (_foreground == foreground) return;
    _foreground = foreground;
    if (!foreground) return _pauseOrResume();
    unawaited(_page.ensureRunning().then((_) => _pauseOrResume()));
  }

  void _pauseOrResume() {
    if (_disposed || !isLive) return;
    _page.bridge.lifecycle(
        !_visible || !_foreground || container.read(modeStateProvider).asleep);
  }

  /// Full screen and small view never run together. Deferred, because the
  /// full-screen page reports from its own build and dispose.
  void _onFullScreen() => scheduleMicrotask(() {
        if (_disposed) return;
        if (_fullScreen.value > 0) {
          unawaited(_page.close());
        } else if (_wanted && _page.phase == SimulatorPhase.closed) {
          connect();
        }
      });

  @override
  void dispose() {
    _disposed = true;
    _fullScreen.removeListener(_onFullScreen);
    _page.removeListener(_onPage);
    client.onUnsent = null;
    unawaited(_link.cancel());
    container.dispose();
    client.dispose();
    _page.dispose();
    super.dispose();
  }
}
