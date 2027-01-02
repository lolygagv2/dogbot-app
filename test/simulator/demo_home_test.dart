import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart' hide ConnectionState;
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:wimz_app/app.dart';
import 'package:wimz_app/core/network/websocket_client.dart';
import 'package:wimz_app/core/simulator/simulator_bridge.dart';
import 'package:wimz_app/core/simulator/simulator_page.dart';
import 'package:wimz_app/domain/providers/auth_provider.dart';
import 'package:wimz_app/domain/providers/connection_provider.dart';
import 'package:wimz_app/domain/providers/demo_robot_provider.dart';
import 'package:wimz_app/domain/providers/mode_provider.dart';
import 'package:wimz_app/domain/providers/telemetry_provider.dart';
import 'package:wimz_app/domain/providers/treat_capacity_provider.dart';
import 'package:wimz_app/domain/providers/webrtc_provider.dart';
import 'package:wimz_app/l10n/l10n.dart';
import 'package:wimz_app/presentation/screens/home/home_screen.dart';
import 'package:wimz_app/presentation/screens/simulator/simulator_screen.dart';
import 'package:wimz_app/presentation/widgets/controls/ask_wimz.dart';
import 'package:wimz_app/presentation/widgets/demo/demo_home_scope.dart';
import 'package:wimz_app/presentation/widgets/demo/demo_trick_bar.dart';
import 'package:wimz_app/presentation/theme/app_theme.dart';

/// Stands in for the WebView: records what it is asked and what it is sent.
class _FakePage extends SimulatorPage {
  final opened = <Map<String, String>>[];
  final sent = <Map<String, dynamic>>[];
  int closed = 0;
  SimulatorPhase _p = SimulatorPhase.closed;

  @override
  late final SimulatorBridge bridge = SimulatorBridge((js) async {
    final lit =
        RegExp(r'window\.wimzHost\((.*)\)$', dotAll: true).firstMatch(js)![1]!;
    sent.add(jsonDecode(jsonDecode(lit) as String) as Map<String, dynamic>);
  });
  @override
  SimulatorPhase get phase => _p;
  @override
  WebViewController? get web => null;

  void _go(SimulatorPhase p) {
    _p = p;
    notifyListeners();
  }

  @override
  Future<void> open(Map<String, String> query, Color background) async {
    opened.add(query);
    _go(SimulatorPhase.starting);
  }

  @override
  Future<void> close() async {
    closed++;
    bridge.reset();
    _go(SimulatorPhase.closed);
  }

  /// What the real page reports once the world is drawn.
  void goLive({int battery = 88}) {
    bridge
      ..receive('{"t":"ready"}')
      ..receive('{"t":"session","env":"apartment","mode":"free"}');
    state(battery: battery);
    _go(SimulatorPhase.live);
  }

  void state({int battery = 88, bool music = false}) =>
      bridge.receive(jsonEncode({
        't': 'state',
        'state': {
          'battery': battery, 'charging': false, 'treats_remaining': 21, //
          'treats_capacity': 33, 'mode': 'idle', 'pan': 0, 'tilt': 0,
          'night_vision': false, 'music': music,
          'dogs_in_view': ['Elsa'], 'behavior': 'sitting',
        }
      }));

  List<Map<String, dynamic>> take(String type) =>
      sent.where((m) => m['t'] == 'command' && m['type'] == type).toList();
  List<Object?> get lifecycle => [
        for (final m in sent)
          if (m['t'] == 'lifecycle') m['state']
      ];

  @override
  // ignore: must_call_super
  void dispose() {
    closed++;
  }
}

class _NoHttp extends HttpOverrides {
  int clients = 0;
  @override
  HttpClient createHttpClient(SecurityContext? context) {
    clients++;
    return super.createHttpClient(context);
  }
}

/// The real one reads other providers while the test's root container closes.
class _NoVideo extends StateNotifier<WebRTCConnectionState>
    implements WebRTCNotifier {
  _NoVideo() : super(const WebRTCConnectionState());
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _DemoOn extends StateNotifier<ConnectionState>
    implements ConnectionNotifier {
  _DemoOn()
      : super(const ConnectionState(
            status: ConnectionStatus.robotOnline, isDemoMode: true));
  void end() => state = const ConnectionState();
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

Future<void> _pump(WidgetTester t, [int n = 8]) async {
  for (var i = 0; i < n; i++) {
    await t.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  late _FakePage page;
  late _DemoOn conn;
  final l = lookupAppLocalizations(const Locale('en'));

  Future<GoRouter> home(WidgetTester tester,
      {Size size = const Size(390, 740),
      Locale locale = const Locale('en')}) async {
    tester.view
      ..physicalSize = size
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    page = _FakePage();
    conn = _DemoOn();
    final router = GoRouter(initialLocation: '/home', routes: [
      GoRoute(
          path: '/home',
          builder: (_, __) => const DemoHomeScope(child: HomeScreen())),
      GoRoute(
          path: SimulatorScreen.path, builder: (_, __) => const _FullScreen()),
    ]);
    await tester.pumpWidget(ProviderScope(
      overrides: [
        connectionProvider.overrideWith((ref) => conn),
        webrtcProvider.overrideWith((ref) => _NoVideo()),
        simulatorPageFactoryProvider.overrideWithValue(() => page),
      ],
      child: MaterialApp.router(
        theme: AppTheme.dark,
        locale: locale,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        routerConfig: router,
      ),
    ));
    await _pump(tester);
    return router;
  }

  ProviderContainer inner(WidgetTester t) =>
      ProviderScope.containerOf(t.element(find.byType(HomeScreen)));

  setUp(() => SharedPreferences.setMockInitialValues({}));

  // The default test font is about twice as wide as the real one.
  setUpAll(() async {
    final root = Platform.environment['FLUTTER_ROOT'] ?? '/home/morgan/flutter';
    final dir = '$root/bin/cache/artifacts/material_fonts';
    Future<ByteData> font(String f) async =>
        ByteData.view((await File('$dir/$f').readAsBytes()).buffer);
    final roboto = FontLoader('Roboto');
    for (final f in ['Regular', 'Medium', 'Bold']) {
      roboto.addFont(font('Roboto-$f.ttf'));
    }
    await roboto.load();
    await (FontLoader('MaterialIcons')
          ..addFont(font('MaterialIcons-Regular.otf')))
        .load();
  });

  testWidgets('Connect shows the 3D dogs, and the buttons reach them',
      (tester) async {
    SharedPreferences.setMockInitialValues({
      'auth_email': 'someone@example.com',
      'auth_token': 'real-token',
      'dog_profiles_someone@example.com': '[]',
      'paired_device_id': 'wimz_robot_01',
    });
    final prefs = await SharedPreferences.getInstance();
    final before = {for (final k in prefs.getKeys()) k: prefs.get(k)};
    final http = _NoHttp();
    HttpOverrides.global = http;
    addTearDown(() => HttpOverrides.global = null);
    final storage = <String>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
        (c) async {
      storage.add(c.method);
      return null;
    });
    final mic = <String>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        const MethodChannel('com.llfbandit.record/messages'), (c) async {
      mic.add(c.method);
      return null;
    });

    await home(tester);
    expect(page.opened, isEmpty, reason: 'nothing heavy before the tap');
    expect(find.text(l.demoDrive), findsOneWidget);
    await tester.tap(find.text(l.webrtcTapToConnect), warnIfMissed: false);
    await _pump(tester);
    expect(page.opened.single,
        {'lang': 'en', 'env': 'apartment', 'mode': 'free', 'embed': '1'});
    page.goLive();
    await _pump(tester);
    expect(find.text(l.webrtcTapToConnect), findsNothing);
    expect(find.text(l.demoVideoSimulated), findsOneWidget);
    expect(inner(tester).read(telemetryProvider).battery, 88);
    expect(page.take('set_mode').last['payload'], {'mode': 'idle'});

    await tester.tap(find.byIcon(Icons.campaign));
    await tester.tap(find.byIcon(Icons.pets).last);
    await tester.tap(find.byIcon(Icons.airline_seat_recline_normal));
    await tester.tap(find.byIcon(Icons.mic_none).last);
    await _pump(tester);
    expect(page.take('call_dog').single['payload'], {'dog': 'bezik'});
    expect(page.take('dispense_treat'), hasLength(1));
    expect(page.take('play_voice').single['payload'],
        {'voice_type': 'sit', 'dog': 'bezik'});
    expect(page.take('ptt_play'), hasLength(1));
    await _pump(tester, 40);

    // Another dog, held in memory only.
    await tester.tap(find.text('B'));
    await _pump(tester);
    await tester.tap(find.text('Teddy'));
    await _pump(tester);
    // The button ignores a second press within half a (real) second.
    await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 600)));
    await tester.tap(find.byIcon(Icons.campaign));
    await _pump(tester);
    expect(page.take('call_dog').last['payload'], {'dog': 'teddy'});

    // Barking and treats appear in the Silent Guardian feed.
    inner(tester)
        .read(modeStateProvider.notifier)
        .setMode(RobotMode.silentGuardian);
    await _pump(tester);
    expect(page.take('set_mode').last['payload'], {'mode': 'silent_guardian'});
    for (var i = 0; i < 3; i++) {
      page.bridge.receive(
          '{"t":"event","name":"bark","data":{"dog":"bezik","growl":false}}');
    }
    page.bridge
        .receive('{"t":"event","name":"treat.dispensed","data":{"left":20}}');
    await _pump(tester);
    expect(find.text(l.eventFeedRecentEvents(2)), findsOneWidget);

    expect(tester.takeException(), isNull);
    expect(mic, isEmpty, reason: 'the microphone must not be touched');
    expect(http.clients, 0, reason: 'no HTTP client may be created');
    expect(storage, isEmpty, reason: 'the saved login must not be read');
    expect(WebSocketClient().state, WsConnectionState.disconnected);
    expect({for (final k in prefs.getKeys()) k: prefs.get(k)}, before);
    await tester.pumpWidget(const SizedBox());
    await _pump(tester, 60);
    expect(tester.takeException(), isNull);
  });

  testWidgets('coach mode offers the tricks under the picture', (tester) async {
    await home(tester);
    await tester.tap(find.text(l.webrtcTapToConnect), warnIfMissed: false);
    page.goLive();
    await _pump(tester);
    expect(find.byType(DemoTrickBar), findsNothing);
    await tester.tap(find.byIcon(Icons.pause_circle_outline).first);
    await _pump(tester);
    await tester.tap(find.text(RobotMode.coach.localizedLabel(l)).last);
    await _pump(tester);
    expect(find.byType(HomeScreen), findsOneWidget);
    await tester.tap(find.widgetWithText(ActionChip, l.quickActionsSit));
    await _pump(tester);
    expect(page.take('force_trick').single['payload'],
        {'trick': 'sit', 'dog': 'bezik'});
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox());
    await _pump(tester, 60);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a button pressed before Connect starts the picture, then acts',
      (tester) async {
    await home(tester);
    await tester.tap(find.byIcon(Icons.campaign));
    await _pump(tester);
    expect(page.opened, hasLength(1));
    page.goLive();
    await _pump(tester);
    expect(page.take('call_dog'), hasLength(1));
    await tester.pumpWidget(const SizedBox());
    await _pump(tester, 60);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Demo Drive goes full screen; the small view closes and returns',
      (tester) async {
    final router = await home(tester);
    await tester.tap(find.text(l.webrtcTapToConnect), warnIfMissed: false);
    page.goLive();
    await _pump(tester);
    await tester.tap(find.text(l.demoDrive));
    await _pump(tester);
    expect(find.text('FULL SCREEN'), findsOneWidget);
    expect(page.phase, SimulatorPhase.closed);
    router.pop();
    await _pump(tester);
    expect(page.opened, hasLength(2), reason: 'the picture comes back');
    page.goLive();
    await _pump(tester);
    expect(find.text(l.demoVideoSimulated), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox());
    await _pump(tester, 60);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
      'pauses in the background and while asleep; mutes; fails politely',
      (tester) async {
    await home(tester);
    await tester.tap(find.text(l.webrtcTapToConnect), warnIfMissed: false);
    page.goLive();
    await _pump(tester);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    await _pump(tester);
    expect(page.lifecycle.last, 'paused');
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await _pump(tester);
    expect(page.lifecycle.last, 'resumed');
    await tester.tap(find.byIcon(Icons.volume_up).first);
    await _pump(tester);
    expect(page.sent.last, {'t': 'sound', 'on': false});
    inner(tester).read(modeStateProvider.notifier).setSleep(true);
    await _pump(tester);
    expect(page.lifecycle.last, 'paused');
    expect(find.text(l.webrtcAsleep), findsOneWidget);
    inner(tester).read(modeStateProvider.notifier).setSleep(false);
    await _pump(tester);
    expect(page.lifecycle.last, 'resumed');
    page._go(SimulatorPhase.failed);
    await _pump(tester);
    await tester.tap(find.text(l.retry));
    expect(page.opened, hasLength(2));
    expect(page.opened.last['mute'], '1', reason: 'stays muted');
    await tester.pumpWidget(const SizedBox());
    await _pump(tester, 60);
    expect(tester.takeException(), isNull);
  });

  testWidgets('no button reaches the microphone, network or a real robot',
      (tester) async {
    SharedPreferences.setMockInitialValues({
      'auth_email': 'someone@example.com',
      'auth_token': 'real-token',
      'paired_device_id': 'wimz_robot_01',
    });
    final prefs = await SharedPreferences.getInstance();
    final before = {for (final k in prefs.getKeys()) k: prefs.get(k)};
    final http = _NoHttp();
    HttpOverrides.global = http;
    addTearDown(() => HttpOverrides.global = null);
    final calls = <String>[];
    for (final name in [
      'com.llfbandit.record/messages',
      'plugins.it_nomads.com/flutter_secure_storage',
      'miguelruivo.flutter.plugins.filepicker',
      'flutter.baseflow.com/permissions/methods',
    ]) {
      tester.binding.defaultBinaryMessenger
          .setMockMethodCallHandler(MethodChannel(name), (c) async {
        calls.add('$name ${c.method}');
        return null;
      });
    }
    final real = <Object?>[];
    WebSocketClient().debugCommandSink = real.add;
    addTearDown(() => WebSocketClient().debugCommandSink = null);

    await home(tester);
    await tester.tap(find.text(l.webrtcTapToConnect), warnIfMissed: false);
    page.goLive();
    await _pump(tester);
    expect(inner(tester).read(treatCapacityProvider), 33);
    expect(find.text('21/33'), findsOneWidget);
    expect(find.byType(HoldToTalkButton), findsNothing);
    expect(find.byIcon(Icons.file_upload), findsNothing);

    Future<int> pressAll() async {
      final spots = <Offset>{
        for (final type in [InkWell, GestureDetector, IconButton, Listener])
          for (final e in find
              .descendant(
                  of: find.byType(HomeScreen), matching: find.byType(type))
              .hitTestable()
              .evaluate())
            tester.getCenter(find.byWidget(e.widget).first)
      };
      for (final at in spots) {
        for (final hold in [false, true]) {
          final g = await tester.startGesture(at);
          await tester.pump(Duration(milliseconds: hold ? 700 : 50));
          await g.up();
          await _pump(tester, 4);
          // Close whatever opened: a sheet, or the full-screen game.
          final nav =
              Navigator.of(tester.element(find.byType(Scaffold).first));
          while (nav.canPop()) {
            nav.pop();
            await _pump(tester, 6);
          }
          if (page.phase != SimulatorPhase.live) {
            page.goLive();
            await _pump(tester, 2);
          }
        }
      }
      return spots.length;
    }

    for (final mode in [
      RobotMode.idle,
      RobotMode.coach,
      RobotMode.silentGuardian
    ]) {
      inner(tester).read(modeStateProvider.notifier).setSleep(false);
      inner(tester).read(modeStateProvider.notifier).setMode(mode);
      await _pump(tester);
      expect(await pressAll(), greaterThan(4), reason: '$mode');
    }

    expect(page.take('dispense_treat'), isNotEmpty);
    expect(calls, isEmpty);
    expect(http.clients, 0);
    expect(real, isEmpty, reason: 'nothing may go to the real robot link');
    expect({for (final k in prefs.getKeys()) k: prefs.get(k)}, before);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox());
    await _pump(tester, 60);
  });

  testWidgets('leaving the demo removes the simulated robot', (tester) async {
    await home(tester);
    await tester.tap(find.text(l.webrtcTapToConnect), warnIfMissed: false);
    page.goLive();
    await _pump(tester);
    conn.end();
    await _pump(tester);
    expect(inner(tester).read(demoRobotProvider), isNull);
    expect(find.text(l.demoDrive), findsNothing);
    expect(page.closed, greaterThan(0));
    tester.takeException(); // the real video view has no plugin in tests
    await tester.pumpWidget(const SizedBox());
    await _pump(tester, 60);
    tester.takeException();
  });

  for (final locale in const [Locale('en'), Locale('ko')]) {
    for (final size in const [Size(320, 568), Size(390, 740), Size(844, 390)]) {
      testWidgets('fits $size in $locale', (tester) async {
        await home(tester, size: size, locale: locale);
        expect(tester.takeException(), isNull);
        final t = lookupAppLocalizations(locale);
        await tester.tap(find.text(t.webrtcTapToConnect), warnIfMissed: false);
        expect(page.opened, hasLength(1));
        page.goLive();
        await _pump(tester);
        inner(tester).read(modeStateProvider.notifier).setMode(RobotMode.coach);
        await _pump(tester);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox());
        await _pump(tester, 60);
      });
    }
  }

  testWidgets('in the real app: sample data → home, and Manual opens the game',
      (tester) async {
    tester.view
      ..physicalSize = const Size(390, 844)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    page = _FakePage();
    await tester.pumpWidget(ProviderScope(overrides: [
      simulatorPageFactoryProvider.overrideWithValue(() => page),
      webrtcProvider.overrideWith((ref) => _NoVideo()),
    ], child: const WimzApp()));
    for (var i = 0; i < 100; i++) {
      final c = ProviderScope.containerOf(
          tester.element(find.byType(Scaffold).first));
      if (!c.read(authProvider).bootstrapping) break;
      await tester.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pump(const Duration(milliseconds: 100));
    }
    final router = GoRouter.of(tester.element(find.byType(Scaffold).first));
    router.go('/demo');
    await _pump(tester, 12);
    expect(find.text(l.demoDrive), findsOneWidget);
    await tester.tap(find.text(l.webrtcTapToConnect), warnIfMissed: false);
    page.goLive();
    await _pump(tester);
    // Another tab covers the picture.
    router.go('/settings');
    await _pump(tester);
    expect(page.lifecycle.last, 'paused');
    router.go('/home');
    await _pump(tester);
    expect(page.lifecycle.last, 'resumed');
    for (final path in ['/drive', '/coach']) {
      router.push(path);
      await _pump(tester);
      expect(find.byType(SimulatorScreen), findsOneWidget, reason: path);
      expect(page.phase, SimulatorPhase.closed);
      router.pop();
      await _pump(tester, 12);
      expect(find.byType(HomeScreen), findsOneWidget);
      page.goLive();
      await _pump(tester);
    }
    // The root app's own start-up work (paired robots) ends after a moment.
    await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 1500)));
    await _pump(tester, 100);
    tester.takeException();
    await tester.pumpWidget(const SizedBox());
    await _pump(tester, 100);
    tester.takeException();
  });
}

class _FullScreen extends StatefulWidget {
  const _FullScreen();
  @override
  State<_FullScreen> createState() => _FullScreenState();
}

class _FullScreenState extends State<_FullScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance
        .addPostFrameCallback((_) => SimulatorScreen.open.value++);
  }

  @override
  void dispose() {
    SimulatorScreen.open.value--;
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => const Text('FULL SCREEN');
}
