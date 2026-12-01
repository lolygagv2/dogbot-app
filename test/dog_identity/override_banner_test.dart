// APP2 acceptance: T1, T2, T3 (status fixtures, contract C3).
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wimz_app/data/models/dog_identity.dart';
import 'package:wimz_app/domain/providers/dog_identity_provider.dart';
import 'package:wimz_app/domain/providers/robot_state_provider.dart';
import 'package:wimz_app/presentation/widgets/dog_identity/override_banner.dart';

import 'fixtures.dart';

void main() {
  late FakeIdentityApi api;
  late ProviderContainer container;
  late DateTime clock;

  Future<void> start(WidgetTester tester, Map<String, dynamic> status) async {
    api = FakeIdentityApi();
    container = await startContainer(api);
    addTearDown(container.dispose);
    await tester.pumpWidget(app(
      container,
      Column(children: [
        // Stands in for the dog picker: what the picker shows as selected.
        Consumer(
          builder: (_, ref, __) => Text(
              'picker:${ref.watch(shownSelectedDogProvider)?.name ?? 'none'}'),
        ),
        DogOverrideBanner(now: () => clock),
      ]),
    ));
    await tester.pump(const Duration(milliseconds: 50));
    sendStatus(status);
    await tester.pump(const Duration(milliseconds: 50));
    await tester.pump();
  }

  testWidgets('T1: override for Bezik ending in 20 minutes', (tester) async {
    clock = DateTime(2026, 12, 1, 15, 20);
    final ends = clock.add(const Duration(minutes: 20));
    await start(tester, statusFixture(enabled: true, expiresAt: ends));

    expect(container.read(dogIdentityEnabledProvider), isTrue);
    expect(find.text('Bezik until 3:40 PM'), findsOneWidget);
    expect(find.text('Set by Claude: Bezik ate the last 3 treats'),
        findsOneWidget);
    expect(find.widgetWithText(TextButton, 'Cancel'), findsOneWidget);
    // The picker keeps showing selected_dog_id.
    expect(find.text('picker:Elsa'), findsOneWidget);
  });

  testWidgets('T2: gone within 30 s once the end time is past, no new status',
      (tester) async {
    clock = DateTime(2026, 12, 1, 15, 20);
    final ends = clock.add(const Duration(minutes: 20));
    await start(tester, statusFixture(enabled: true, expiresAt: ends));
    expect(find.text('Bezik until 3:40 PM'), findsOneWidget);

    clock = ends.add(const Duration(seconds: 1)); // phone clock passes the end
    await tester.pump(DogOverrideBanner.recheckEvery);
    expect(find.textContaining('Bezik until'), findsNothing);
    expect(find.text('Cancel'), findsNothing);
  });

  testWidgets('T3: flag false with the same override fields shows no banner',
      (tester) async {
    clock = DateTime(2026, 12, 1, 15, 20);
    final ends = clock.add(const Duration(minutes: 20));
    await start(tester, statusFixture(enabled: false, expiresAt: ends));

    expect(container.read(dogIdentityStatusProvider)?.overrideDogId, bezik.id);
    expect(container.read(dogIdentityEnabledProvider), isFalse);
    expect(find.textContaining('Bezik until'), findsNothing);
    expect(find.text('Cancel'), findsNothing);
  });

  testWidgets('Cancel calls override/clear and renders from the next status',
      (tester) async {
    clock = DateTime(2026, 12, 1, 15, 20);
    final ends = clock.add(const Duration(minutes: 20));
    await start(tester, statusFixture(enabled: true, expiresAt: ends));

    await tester.tap(find.text('Cancel'));
    await tester.pump(const Duration(milliseconds: 50));
    expect(api.calls, contains('POST override/clear'));
    // Still drawn until a status says otherwise.
    expect(find.text('Bezik until 3:40 PM'), findsOneWidget);

    sendStatus(statusFixture(enabled: true, withOverride: false, version: 2));
    await tester.pump(const Duration(milliseconds: 50));
    await tester.pump();
    expect(find.textContaining('Bezik until'), findsNothing);
  });

  testWidgets('Cancel answered cleared=false says no override was active',
      (tester) async {
    clock = DateTime(2026, 12, 1, 15, 20);
    final ends = clock.add(const Duration(minutes: 20));
    await start(tester, statusFixture(enabled: true, expiresAt: ends));
    api.cleared = false;
    api.status = statusFixture(enabled: true, withOverride: false);

    await tester.tap(find.text('Cancel'));
    await tester.pump(const Duration(milliseconds: 50));
    await tester.pump();
    expect(find.text('No override was active.'), findsOneWidget);
    // The next status has no override: the banner is gone.
    expect(find.textContaining('Bezik until'), findsNothing);
    await tester.pump(const Duration(seconds: 5)); // snackbar timer
  });

  testWidgets('Cancel refused with robot_offline keeps the banner',
      (tester) async {
    clock = DateTime(2026, 12, 1, 15, 20);
    final ends = clock.add(const Duration(minutes: 20));
    await start(tester, statusFixture(enabled: true, expiresAt: ends));
    api.clearRefusal = const IdentityRefusal('robot_offline', 'robot_offline');

    await tester.tap(find.text('Cancel'));
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.text('Bezik until 3:40 PM'), findsOneWidget);
    expect(
        find.text('The robot is offline. This ends by itself at 3:40 PM.'),
        findsOneWidget);
  });
}
