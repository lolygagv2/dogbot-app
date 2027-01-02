import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/network/websocket_client.dart';
import '../../core/services/local_connection_service.dart';
import '../../core/simulator/sim_websocket_client.dart';
import '../../data/models/dog_profile.dart';
import '../../data/models/robot_state.dart';
import 'auth_provider.dart';
import 'connection_mode_provider.dart';
import 'connection_provider.dart';
import 'dog_profiles_provider.dart';
import 'robot_state_provider.dart';
import 'settings_provider.dart';
import 'webrtc_provider.dart';

/// Reports "robot online" for the simulated robot. It never connects.
class SimConnectionNotifier extends StateNotifier<ConnectionState>
    implements ConnectionNotifier {
  SimConnectionNotifier()
      : super(const ConnectionState(
          status: ConnectionStatus.robotOnline,
          pairingStatus: PairingStatus.paired,
          isDemoMode: true,
          host: 'simulator',
          port: 0,
        ));

  @override
  Future<bool> connect(String host, [int port = 8000]) async => true;

  @override
  Future<void> disconnect() async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

// The real versions of these sign in, call the relay or read the saved token
// as soon as they are created, and the control providers reach them
// indirectly. Here they only hold an empty value.
class _NoAuth extends StateNotifier<AuthState> implements AuthNotifier {
  _NoAuth() : super(const AuthState());
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _NoLocalLink extends StateNotifier<LocalConnectionData>
    implements LocalConnectionNotifier {
  _NoLocalLink() : super(const LocalConnectionData());
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _NoDogs extends StateNotifier<List<DogProfile>>
    implements DogProfilesNotifier {
  _NoDogs() : super(const []);
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _NoRobotRecord extends StateNotifier<RobotState?>
    implements RobotStateNotifier {
  _NoRobotRecord() : super(null);
  @override
  bool get isLocalMode => true;
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

/// A separate provider world for the simulated robot.
///
/// The app's own control providers (motor, servo, treat, call, telemetry) run
/// here unchanged, but the robot link underneath them is [client]. The
/// container has no parent, so nothing in it can read or change the providers
/// that belong to the real robot, the account or the relay. Dispose it with
/// whatever made it.
ProviderContainer createSimulatorContainer(SimWebSocketClient client) =>
    ProviderContainer(overrides: [
      websocketClientProvider.overrideWithValue(client),
      connectionProvider.overrideWith((ref) => SimConnectionNotifier()),
      // Drive over the link above, not over a WebRTC data channel.
      isLocalModeProvider.overrideWithValue(true),
      isCloudModeProvider.overrideWithValue(false),
      webrtcStateProvider.overrideWithValue(WebRTCState.disconnected),
      authProvider.overrideWith((ref) => _NoAuth()),
      localConnectionProvider.overrideWith((ref) => _NoLocalLink()),
      dogProfilesProvider.overrideWith((ref) => _NoDogs()),
      robotStateProvider.overrideWith((ref) => _NoRobotRecord()),
      // The steering trim belongs to the customer's own robot.
      motorTrimProvider.overrideWithValue(0),
    ]);
