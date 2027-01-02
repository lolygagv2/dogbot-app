import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/network/websocket_client.dart';
import '../../core/services/local_connection_service.dart';
import '../../core/simulator/sim_websocket_client.dart';
import '../../data/models/dog_profile.dart';
import '../../data/models/robot_state.dart';
import '../../l10n/l10n.dart';
import 'agent_talk_provider.dart';
import 'auth_provider.dart';
import 'connection_mode_provider.dart';
import 'connection_provider.dart';
import 'device_provider.dart';
import 'dog_profiles_provider.dart';
import 'l10n_provider.dart';
import 'push_to_talk_provider.dart';
import 'robot_state_provider.dart';
import 'settings_provider.dart';
import 'treat_capacity_provider.dart';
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

/// The simulated dogs. Held in memory only; adding or editing does nothing.
class _SimDogs extends StateNotifier<List<DogProfile>>
    implements DogProfilesNotifier {
  _SimDogs()
      : super([
          for (final d in SimWebSocketClient.dogs.entries)
            DogProfile(id: d.key, name: d.value, breed: 'Pomeranian'),
        ]);
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _SimDeviceId extends StateNotifier<String> implements DeviceIdNotifier {
  _SimDeviceId() : super(SimWebSocketClient.deviceId);
  @override
  Future<void> get loadReady async {}
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _SimSelectedDog extends StateNotifier<DogProfile?>
    implements SelectedDogNotifier {
  _SimSelectedDog(DogProfile super.first);
  @override
  Future<void> selectDog(DogProfile dog) async => state = dog;
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

/// The Talk button: dogs hear WIM-Z's recorded greeting. The microphone is
/// never opened.
class _SimTalk extends StateNotifier<PttStateData>
    implements PushToTalkNotifier {
  _SimTalk(this._client) : super(const PttStateData());
  final SimWebSocketClient _client;

  @override
  Future<bool> startRecording() async {
    if (state.isBusy) return false;
    _client.sendAudioMessage('', 'none', 0);
    state = const PttStateData(state: PttState.sending);
    Timer(const Duration(seconds: 3), () {
      if (mounted) state = const PttStateData();
    });
    return true;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

/// The simulated box holds 33; nothing is stored.
class _SimTreatCapacity extends StateNotifier<int>
    implements TreatCapacityNotifier {
  _SimTreatCapacity() : super(33);
  @override
  Future<void> setCapacity(int capacity) async {}
}

/// "Ask WIM-Z" records and calls the relay, so here it does neither.
class _NoAgentTalk extends StateNotifier<AgentTalkState>
    implements AgentTalkNotifier {
  _NoAgentTalk() : super(const AgentTalkState());
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _NoVideo extends StateNotifier<WebRTCConnectionState>
    implements WebRTCNotifier {
  _NoVideo() : super(const WebRTCConnectionState());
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
///
/// [l10n] supplies the app's current language; [extra] adds overrides.
ProviderContainer createSimulatorContainer(SimWebSocketClient client,
        {AppLocalizations Function()? l10n,
        List<Override> extra = const []}) =>
    ProviderContainer(overrides: [
      ...extra,
      websocketClientProvider.overrideWithValue(client),
      connectionProvider.overrideWith((ref) => SimConnectionNotifier()),
      // Drive over the link above, not over a WebRTC data channel.
      isLocalModeProvider.overrideWithValue(true),
      isCloudModeProvider.overrideWithValue(false),
      webrtcProvider.overrideWith((ref) => _NoVideo()),
      webrtcStateProvider.overrideWithValue(WebRTCState.disconnected),
      authProvider.overrideWith((ref) => _NoAuth()),
      localConnectionProvider.overrideWith((ref) => _NoLocalLink()),
      dogProfilesProvider.overrideWith((ref) => _SimDogs()),
      deviceIdProvider.overrideWith((ref) => _SimDeviceId()),
      hasSelectedDeviceProvider.overrideWith((ref) => true),
      selectedDogProvider.overrideWith(
          (ref) => _SimSelectedDog(ref.watch(dogProfilesProvider).first)),
      treatCapacityProvider.overrideWith((ref) => _SimTreatCapacity()),
      agentTalkProvider.overrideWith((ref) => _NoAgentTalk()),
      pushToTalkProvider.overrideWith((ref) => _SimTalk(client)),
      if (l10n != null) l10nProvider.overrideWith((ref) => l10n()),
      robotStateProvider.overrideWith((ref) => _NoRobotRecord()),
      // The steering trim belongs to the customer's own robot.
      motorTrimProvider.overrideWithValue(0),
    ]);
