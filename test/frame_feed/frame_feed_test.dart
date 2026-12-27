// Frame Feed v1 (shared contract 1.0, 2026-12-26) acceptance T1-T7, against
// fixtures in the contract's JSON shapes (F5 status fields, F8 replies).
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:wimz_app/data/datasources/frame_feed_api.dart';
import 'package:wimz_app/data/models/dog_identity.dart';
import 'package:wimz_app/data/models/frame_feed.dart';
import 'package:wimz_app/domain/providers/auth_provider.dart';
import 'package:wimz_app/domain/providers/frame_feed_provider.dart';
import 'package:wimz_app/l10n/l10n.dart';
import 'package:wimz_app/presentation/widgets/frame_feed/frame_feed_settings_row.dart';
import 'package:wimz_app/presentation/widgets/frame_feed/record_trick_sheet.dart';
import 'package:wimz_app/theme/wimz_theme.dart';

/// The relay's status payload for the app, with the F5 fields.
Map<String, dynamic> statusFixture({
  bool? available,
  bool? enabled,
  int? saved,
  int? sent,
}) =>
    {
      'device_id': 'wimz_robot_05',
      'robot_online': true,
      'mode': 'idle',
      if (available != null) 'frame_feed_available': available,
      if (enabled != null) 'frame_feed_enabled': enabled,
      if (saved != null) 'frame_feed_saved_today': saved,
      if (sent != null) 'frame_feed_sent_today': sent,
    };

/// The relay's F8 endpoints, answered from fixtures.
class FakeFrameFeedApi extends FrameFeedApi {
  FakeFrameFeedApi() : super.fake();

  Object? enabledReply; // bool, or a FrameFeedRefusal
  Object? tagReply; // Map (F8 row 2 body), or a FrameFeedRefusal
  final calls = <String>[];

  @override
  Future<bool> setEnabled(String token, bool enabled,
      {required String? deviceId}) async {
    calls.add('enabled:$enabled@$deviceId');
    final r = enabledReply;
    if (r is FrameFeedRefusal) throw r;
    return r as bool;
  }

  @override
  Future<TagBurstResult> tagBurst(String token, String tagText,
      {required String? deviceId}) async {
    calls.add('tag:$tagText@$deviceId');
    final r = tagReply;
    if (r is FrameFeedRefusal) throw r;
    final m = r as Map;
    return TagBurstResult(
        burstId: m['burst_id'] as String?,
        framesSaved: m['frames_saved'] as int);
  }
}

void main() {
  late FakeFrameFeedApi api;

  ProviderContainer container(Map<String, dynamic> status) {
    SharedPreferences.setMockInitialValues({});
    api = FakeFrameFeedApi();
    final parsed = DogIdentityStatus.tryParse(status)!.frameFeed;
    final c = ProviderContainer(overrides: [
      authTokenProvider.overrideWithValue('test-token'),
      frameFeedApiProvider.overrideWithValue(api),
      frameFeedStatusProvider.overrideWithValue(parsed),
      frameFeedStatusRefreshProvider.overrideWithValue(() {}),
      frameFeedDeviceIdProvider.overrideWithValue(() => 'wimz_robot_05'),
    ]);
    addTearDown(c.dispose);
    return c;
  }

  Widget app(ProviderContainer c, Widget child) => UncontrolledProviderScope(
        container: c,
        child: MaterialApp(
          theme: WimzTheme.light,
          locale: const Locale('en'),
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(body: child),
        ),
      );

  group('F8 requests carry device_id like the treat button', () {
    late RequestOptions sent;
    FrameFeedApi wired(Map<String, dynamic> reply) {
      final dio = Dio(BaseOptions(baseUrl: 'https://relay.test'));
      dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) {
        sent = o;
        h.resolve(Response(requestOptions: o, statusCode: 200, data: reply));
      }));
      return FrameFeedApi(dio);
    }

    test('POST /api/frame-feed/enabled', () async {
      final on = await wired({'frame_feed_enabled': true})
          .setEnabled('jwt', true, deviceId: 'wimz_robot_05');
      expect(on, isTrue);
      expect(sent.method, 'POST');
      expect(sent.path, '/api/frame-feed/enabled');
      expect(sent.data, {'enabled': true, 'device_id': 'wimz_robot_05'});
    });

    test('POST /api/frame-feed/tag-burst, 30 s timeout', () async {
      final r = await wired({'burst_id': 'x', 'frames_saved': 28})
          .tagBurst('jwt', 'spin', deviceId: 'wimz_robot_05');
      expect(r.framesSaved, 28);
      expect(sent.method, 'POST');
      expect(sent.path, '/api/frame-feed/tag-burst');
      expect(sent.data, {'tag_text': 'spin', 'device_id': 'wimz_robot_05'});
      expect(sent.receiveTimeout, const Duration(seconds: 30));
    });
  });

  group('refusals are read from detail.refused / detail.reason', () {
    FrameFeedApi refusing(int status, Map<String, dynamic> body) {
      final dio = Dio(BaseOptions(baseUrl: 'https://relay.test'));
      dio.interceptors.add(InterceptorsWrapper(onRequest: (o, h) {
        final r = Response(requestOptions: o, statusCode: status, data: body);
        if (status >= 400) {
          h.reject(DioException(
              requestOptions: o,
              response: r,
              type: DioExceptionType.badResponse));
        } else {
          h.resolve(r);
        }
      }));
      return FrameFeedApi(dio);
    }

    Map<String, dynamic> detail(String reason) => {
          'detail': {'code': reason, 'refused': true, 'reason': reason},
        };

    test('4xx error body, both calls', () async {
      await expectLater(
          refusing(409, detail('robot_offline'))
              .setEnabled('jwt', true, deviceId: 'd'),
          throwsA(isA<FrameFeedRefusal>()
              .having((e) => e.reason, 'reason', 'robot_offline')));
      for (final reason in [
        'robot_offline',
        'robot_timeout',
        'feature_disabled',
        'rate_limited',
        'invalid_tag_text',
      ]) {
        await expectLater(
            refusing(429, detail(reason)).tagBurst('jwt', 'spin', deviceId: 'd'),
            throwsA(isA<FrameFeedRefusal>()
                .having((e) => e.reason, 'reason', reason)));
      }
    });

    test('a 200 carrying a refusal is never read as "0 frames"', () async {
      await expectLater(
          refusing(200, detail('rate_limited'))
              .tagBurst('jwt', 'spin', deviceId: 'd'),
          throwsA(isA<FrameFeedRefusal>()
              .having((e) => e.reason, 'reason', 'rate_limited')));
    });
  });

  group('APP1 status fields', () {
    test('absent means false / 0', () {
      final s = DogIdentityStatus.tryParse(statusFixture())!.frameFeed;
      expect(s.available, isFalse);
      expect(s.enabled, isFalse);
      expect(s.savedToday, 0);
      expect(s.sentToday, 0);
    });

    test('parses the four fields', () {
      final c = container(
          statusFixture(available: true, enabled: true, saved: 120, sent: 96));
      expect(c.read(frameFeedAvailableProvider), isTrue);
      expect(c.read(frameFeedStatusProvider),
          const FrameFeedStatus(
              available: true, enabled: true, savedToday: 120, sentToday: 96));
    });
  });

  group('APP2 settings switch', () {
    testWidgets('T1: switch on with "120 saved today, 96 sent"', (tester) async {
      final c = container(
          statusFixture(available: true, enabled: true, saved: 120, sent: 96));
      await tester.pumpWidget(app(c, const FrameFeedSettingsRow()));
      await tester.pump();
      expect(find.text('Help WIM-Z learn'), findsOneWidget);
      expect(
          find.text('Saves cropped pictures of your dog and sends them to '
              'WIM-Z to improve recognition.'),
          findsOneWidget);
      expect(tester.widget<Switch>(find.byType(Switch)).value, isTrue);
      expect(find.text('120 saved today, 96 sent'), findsOneWidget);
    });

    testWidgets('T2: not on the screen when false or absent', (tester) async {
      for (final status in [
        statusFixture(available: false, enabled: true, saved: 5, sent: 5),
        statusFixture(),
      ]) {
        final c = container(status);
        await tester.pumpWidget(app(c, const FrameFeedSettingsRow()));
        await tester.pump();
        expect(find.text('Help WIM-Z learn'), findsNothing);
        expect(find.byType(Switch), findsNothing);
        await tester.pumpWidget(const SizedBox());
      }
    });

    testWidgets('T3: robot_offline puts the switch back and says so',
        (tester) async {
      final c = container(
          statusFixture(available: true, enabled: false, saved: 0, sent: 0));
      api.enabledReply =
          const FrameFeedRefusal(FrameFeedReason.robotOffline, 'robot_offline');
      await tester.pumpWidget(app(c, const FrameFeedSettingsRow()));
      await tester.pump();
      expect(tester.widget<Switch>(find.byType(Switch)).value, isFalse);
      expect(find.textContaining('saved today'), findsNothing);

      await tester.tap(find.byType(Switch));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 800));
      expect(api.calls, ['enabled:true@wimz_robot_05']);
      expect(tester.widget<Switch>(find.byType(Switch)).value, isFalse);
      expect(find.text('The robot is offline. Try again when it is back.'),
          findsOneWidget);
    });

    testWidgets('the switch renders from the reply', (tester) async {
      final c = container(
          statusFixture(available: true, enabled: false, saved: 3, sent: 1));
      api.enabledReply = true;
      await tester.pumpWidget(app(c, const FrameFeedSettingsRow()));
      await tester.pump();
      await tester.tap(find.byType(Switch));
      await tester.pump();
      await tester.pump();
      expect(tester.widget<Switch>(find.byType(Switch)).value, isTrue);
      expect(find.text('3 saved today, 1 sent'), findsOneWidget);
    });
  });

  group('APP3 record trick', () {
    Future<ProviderContainer> openSheet(WidgetTester tester) async {
      final c = container(
          statusFixture(available: true, enabled: true, saved: 0, sent: 0));
      await tester.pumpWidget(app(c, const RecordTrickSheet()));
      await tester.pump();
      return c;
    }

    Finder recordButton() =>
        find.widgetWithText(FilledButton, 'Record 6 seconds');

    test('T4: no Record trick button with frame_feed_enabled false', () {
      final off = container(
          statusFixture(available: true, enabled: false, saved: 0, sent: 0));
      expect(off.read(frameFeedCanRecordProvider), isFalse);
      final hidden = container(statusFixture(enabled: true));
      expect(hidden.read(frameFeedCanRecordProvider), isFalse);
      final on = container(
          statusFixture(available: true, enabled: true, saved: 0, sent: 0));
      expect(on.read(frameFeedCanRecordProvider), isTrue);
    });

    testWidgets('T5: 28 frames saved, spin becomes the first chip',
        (tester) async {
      final c = await openSheet(tester);
      api.tagReply = {'burst_id': 'x', 'frames_saved': 28};
      expect(find.text('Record a trick'), findsOneWidget);
      expect(find.text('Trick name'), findsOneWidget);
      expect(tester.widget<FilledButton>(recordButton()).onPressed, isNull);

      await tester.enterText(find.byType(TextField), ' spin ');
      await tester.pump();
      await tester.tap(recordButton());
      await tester.pump();
      await tester.pump();
      expect(api.calls, ['tag:spin@wimz_robot_05']);
      expect(find.text('Saved 28 pictures of "spin"'), findsOneWidget);
      // Ready to record the same trick again without retyping.
      expect(tester.widget<FilledButton>(recordButton()).onPressed, isNotNull);

      // The next time the sheet opens.
      await tester.pumpWidget(app(c, const SizedBox()));
      await tester.pumpWidget(app(c, const RecordTrickSheet()));
      await tester.pump();
      final chips = tester.widgetList<ActionChip>(find.byType(ActionChip));
      expect((chips.first.label as Text).data, 'spin');
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getStringList(RecentTricksNotifier.prefsKey), ['spin']);
    });

    testWidgets('T6: frames_saved 0 says no dog in view and adds no chip',
        (tester) async {
      await openSheet(tester);
      api.tagReply = {'burst_id': 'x', 'frames_saved': 0};
      await tester.enterText(find.byType(TextField), 'spin');
      await tester.pump();
      await tester.tap(recordButton());
      await tester.pump();
      await tester.pump();
      expect(find.text('No dog in view. Try again.'), findsOneWidget);
      expect(find.byType(ActionChip), findsNothing);
    });

    testWidgets('T7: a 41st character cannot be typed', (tester) async {
      await openSheet(tester);
      await tester.enterText(find.byType(TextField), 'a' * 41);
      await tester.pump();
      expect(
          tester.widget<TextField>(find.byType(TextField)).controller!.text,
          'a' * 40);
    });

    testWidgets('refusals show the brief\'s text', (tester) async {
      await openSheet(tester);
      await tester.enterText(find.byType(TextField), 'spin');
      await tester.pump();
      for (final (reason, text) in [
        (FrameFeedReason.rateLimited, 'Wait a few seconds and try again.'),
        (FrameFeedReason.robotOffline,
            'The robot is offline. Try again when it is back.'),
        (FrameFeedReason.robotTimeout,
            'The robot is offline. Try again when it is back.'),
        (FrameFeedReason.invalidTagText, 'Use a name of 1 to 40 characters.'),
      ]) {
        api.tagReply = FrameFeedRefusal(reason, reason);
        await tester.tap(recordButton());
        await tester.pump();
        await tester.pump();
        expect(find.text(text), findsOneWidget, reason: reason);
      }
      expect(find.byType(ActionChip), findsNothing);
    });

    test('recent list: newest first, no duplicates, keeps 8', () async {
      SharedPreferences.setMockInitialValues({});
      final n = RecentTricksNotifier();
      for (var i = 0; i < 10; i++) {
        await n.add('trick$i');
      }
      await n.add('trick5');
      expect(n.state.length, 8);
      expect(n.state.first, 'trick5');
      expect(n.state.where((t) => t == 'trick5').length, 1);
    });
  });
}
