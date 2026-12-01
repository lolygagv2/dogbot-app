// APP4 acceptance: T9, T10, T11, T12 (fixtures, contract C5 + C15 rows 6-7).
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wimz_app/data/models/dog_identity.dart';
import 'package:wimz_app/data/models/event_media.dart';
import 'package:wimz_app/data/models/notification_event.dart';
import 'package:wimz_app/domain/providers/notifications_provider.dart';
import 'package:wimz_app/l10n/l10n.dart';
import 'package:wimz_app/presentation/screens/notifications/notifications_screen.dart';
import 'package:wimz_app/presentation/widgets/dog_identity/who_ate_it_sheet.dart';

import 'fixtures.dart';

void main() {
  final l = lookupAppLocalizations(const Locale('en'));
  String? nameOf(String id) =>
      id == elsa.id ? 'Elsa' : (id == bezik.id ? 'Bezik' : null);
  TreatReview review(Map<String, dynamic> over) =>
      TreatReview.fromEvent({...treatFixture(), ...over})!;

  group('row line', () {
    test('T9: meant for Elsa, Bezik ate it, by the assistant', () {
      expect(treatReviewLine(l, review({}), nameOf),
          'Meant for Elsa. Bezik ate it. (AI)');
    });

    test('every eaten_outcome', () {
      expect(
          treatReviewLine(
              l,
              review({'eaten_by_dog_id': elsa.id, 'eaten_source': 'owner'}),
              nameOf),
          'Elsa ate it');
      expect(
          treatReviewLine(l, review({'eaten_by_dog_id': elsa.id}), nameOf),
          'Elsa ate it (AI)');
      expect(
          treatReviewLine(
              l,
              review({
                'eaten_outcome': 'eaten_unknown_dog',
                'eaten_by_dog_id': null,
                'eaten_source': 'owner',
              }),
              nameOf),
          'Meant for Elsa. A dog ate it, not sure which.');
      expect(
          treatReviewLine(
              l,
              review({
                'eaten_outcome': 'not_eaten',
                'eaten_by_dog_id': null,
                'eaten_source': 'owner',
              }),
              nameOf),
          'Meant for Elsa. Not eaten.');
      for (final none in ['cant_tell', null, 'something_new']) {
        expect(treatReviewLine(l, review({'eaten_outcome': none}), nameOf),
            isNull);
      }
    });

    test('no intended dog: the "Meant for" part is left out', () {
      expect(
          treatReviewLine(l, review({'intended_for_dog_id': null}), nameOf),
          'Bezik ate it. (AI)');
      expect(
          treatReviewLine(
              l,
              review({
                'intended_for_dog_id': null,
                'eaten_outcome': 'not_eaten',
                'eaten_source': 'owner',
              }),
              nameOf),
          'Not eaten.');
    });
  });

  group('events screen', () {
    late FakeIdentityApi api;
    late ProviderContainer container;

    NotificationEvent treatRow() => NotificationEvent(
          id: 'evt-treat-1',
          type: NotificationEventType.treatDispensed,
          timestamp: DateTime.now().subtract(const Duration(minutes: 5)),
          title: 'Treat Dispensed',
          subtitle: 'For Elsa',
          dogId: elsa.id,
          isRead: true,
        );

    Future<void> start(WidgetTester tester,
        {required bool enabled, int photoCount = 3}) async {
      tester.view.physicalSize = const Size(1200, 2600);
      tester.view.devicePixelRatio = 2.0;
      addTearDown(tester.view.reset);
      api = FakeIdentityApi();
      container = await startContainer(api);
      addTearDown(container.dispose);
      await tester.pumpWidget(app(container, const NotificationsScreen(), bare: true));
      await tester.pump(const Duration(milliseconds: 50));
      sendStatus(statusFixture(
          enabled: enabled, withOverride: false, expiresAt: DateTime.now()));
      final notifier = container.read(notificationsProvider.notifier);
      notifier.addNotification(treatRow());
      // The event record joins its review fields onto the row.
      notifier.applyTreatReview(
          'evt-treat-1',
          EventMedia.fromEvent(treatFixture(photoCount: photoCount))!.review!);
      await tester.pump(const Duration(milliseconds: 50));
      await tester.tap(find.byType(Tab).last, warnIfMissed: false); // Events tab
      await tester.pumpAndSettle();
      expect(find.text('Treat Dispensed'), findsOneWidget);
    }

    testWidgets('T9 on the row, with the camera icon', (tester) async {
      await start(tester, enabled: true);
      expect(find.text('Meant for Elsa. Bezik ate it. (AI)'), findsOneWidget);
      expect(find.byIcon(Icons.photo_camera_outlined), findsOneWidget);
    });

    testWidgets('T10: sheet pre-selects Bezik; Nobody + Save updates the row',
        (tester) async {
      await start(tester, enabled: true);
      await tester.tap(find.text('Treat Dispensed'));
      await tester.pumpAndSettle();

      expect(find.text('Who ate it?'), findsOneWidget);
      expect(api.calls, contains('GET evidence evt-treat-1'));
      // 3 stills, swiped in photo_index order.
      expect(find.text('+0.0 s'), findsOneWidget);
      expect(find.text('1/3'), findsOneWidget);
      await tester.drag(find.byType(PageView).last, const Offset(-600, 0));
      await tester.pumpAndSettle();
      expect(find.text('+2.0 s'), findsOneWidget);
      await tester.drag(find.byType(PageView).last, const Offset(-600, 0));
      await tester.pumpAndSettle();
      expect(find.text('+5.0 s'), findsOneWidget);
      expect(find.text('3/3'), findsOneWidget);

      ChoiceChip chip(String label) =>
          tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, label));
      expect(chip('Bezik').selected, isTrue);
      expect(chip('Elsa').selected, isFalse);
      for (final label in ['Another dog', 'Nobody', "Can't tell"]) {
        expect(chip(label).selected, isFalse);
      }

      await tester.tap(find.widgetWithText(ChoiceChip, 'Nobody'));
      await tester.pump();
      await tester.tap(find.widgetWithText(FilledButton, 'Save'));
      await tester.pumpAndSettle();

      expect(api.lastAttribution,
          {'outcome': 'not_eaten', 'eaten_by_dog_id': null});
      expect(find.text('Who ate it?'), findsNothing);
      expect(find.text('Meant for Elsa. Not eaten.'), findsOneWidget);
      expect(find.textContaining('(AI)'), findsNothing);
    });

    testWidgets('T11: photo_count 0 has no camera icon; its sheet still saves',
        (tester) async {
      await start(tester, enabled: true, photoCount: 0);
      api.evidence = evidenceFixture(stills: 0);
      expect(find.byIcon(Icons.photo_camera_outlined), findsNothing);

      await tester.tap(find.text('Treat Dispensed'));
      await tester.pumpAndSettle();
      expect(find.text('No photos for this treat.'), findsOneWidget);

      await tester.tap(find.widgetWithText(ChoiceChip, 'Elsa'));
      await tester.pump();
      await tester.tap(find.widgetWithText(FilledButton, 'Save'));
      await tester.pumpAndSettle();
      expect(api.lastAttribution,
          {'outcome': 'eaten', 'eaten_by_dog_id': elsa.id});
      expect(find.text('Elsa ate it'), findsOneWidget);
    });

    testWidgets('chip mapping: Another dog and Can\'t tell', (tester) async {
      await start(tester, enabled: true);
      for (final (label, outcome) in [
        ('Another dog', 'eaten_unknown_dog'),
        ("Can't tell", 'cant_tell'),
      ]) {
        await tester.tap(find.text('Treat Dispensed'));
        await tester.pumpAndSettle();
        await tester.tap(find.widgetWithText(ChoiceChip, label));
        await tester.pump();
        await tester.tap(find.widgetWithText(FilledButton, 'Save'));
        await tester.pumpAndSettle();
        expect(api.lastAttribution,
            {'outcome': outcome, 'eaten_by_dog_id': null});
      }
    });

    testWidgets('T12: flag false, the row is as today and a tap opens nothing',
        (tester) async {
      await start(tester, enabled: false);
      expect(find.text('For Elsa'), findsOneWidget);
      expect(find.textContaining('Meant for'), findsNothing);
      expect(find.textContaining('ate it'), findsNothing);
      expect(find.byIcon(Icons.photo_camera_outlined), findsNothing);

      await tester.tap(find.text('Treat Dispensed'));
      await tester.pumpAndSettle();
      expect(find.text('Who ate it?'), findsNothing);
      expect(api.calls, isEmpty);
    });
  });
}
