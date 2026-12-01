// APP3 acceptance on fixtures: T4, T6, T8 and the parts of T5 / T7 that do
// not need a camera, a photo library or a microphone.
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:wimz_app/core/services/push_routes.dart';
import 'package:wimz_app/core/utils/reference_photo.dart';
import 'package:wimz_app/domain/providers/dog_identity_provider.dart';
import 'package:wimz_app/presentation/widgets/dog_identity/tell_them_apart_section.dart';

import 'fixtures.dart';

/// The edit screen's wiring in miniature: the section only while the flag
/// is on, and one Save that sends the notes when they changed.
class _Host extends ConsumerStatefulWidget {
  const _Host();
  @override
  ConsumerState<_Host> createState() => _HostState();
}

class _HostState extends ConsumerState<_Host> {
  final marks = TextEditingController();

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      child: Column(children: [
        if (ref.watch(dogIdentityEnabledProvider))
          TellThemApartSection(
              dogId: bezik.id, dogName: 'Bezik', marksController: marks),
        TextButton(
          onPressed: () => ref
              .read(dogIdentityProvider(bezik.id).notifier)
              .saveMarks(marks.text),
          child: const Text('host-save'),
        ),
      ]),
    );
  }
}

void main() {
  late FakeIdentityApi api;
  late ProviderContainer container;

  Future<void> start(WidgetTester tester, {bool enabled = true}) async {
    tester.view.physicalSize = const Size(1200, 3600);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(tester.view.reset);
    container = await startContainer(api);
    addTearDown(container.dispose);
    await tester.pumpWidget(app(container, const _Host()));
    await tester.pump(const Duration(milliseconds: 50));
    sendStatus(statusFixture(
        enabled: enabled, withOverride: false, expiresAt: DateTime.now()));
    await tester.pump(const Duration(milliseconds: 50));
    await tester.pumpAndSettle();
  }

  setUp(() => api = FakeIdentityApi());

  testWidgets('section text', (tester) async {
    api.identity = identityFixture(marksAssistant: 'white sock on left paw');
    await start(tester);
    for (final text in [
      'Tell them apart',
      'What makes Bezik different',
      'Notes from your AI',
      'white sock on left paw',
      'Reference photos',
      'Add up to 6 clear photos of Bezik.',
      'Name call',
      'Record yourself calling Bezik. WIM-Z plays your recording. '
          'It never imitates your voice.',
      'Hold to record',
      '0/500',
    ]) {
      expect(find.text(text), findsOneWidget, reason: text);
    }
    expect(find.text('Recorded'), findsNothing);
  });

  testWidgets('T4: 500 characters save and come back; a 501st cannot be typed',
      (tester) async {
    await start(tester);
    final field = find.byKey(const ValueKey('identity_marks_field'));
    await tester.enterText(field, 'a' * 501);
    await tester.pump();
    expect(tester.widget<TextField>(field).controller!.text.length, 500);
    expect(find.text('500/500'), findsOneWidget);

    await tester.tap(find.text('host-save'));
    await tester.pumpAndSettle();
    expect(api.lastMarks, 'a' * 500);

    // Reopen the screen: loaded again with C15 row 1.
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 50));
    container.dispose();
    await start(tester);
    expect(
        tester
            .widget<TextField>(
                find.byKey(const ValueKey('identity_marks_field')))
            .controller!
            .text,
        'a' * 500);
  });

  testWidgets('T5 (grid half): with 6 photos the add tile is gone',
      (tester) async {
    api.identity = identityFixture(
        references: [for (var i = 0; i < 5; i++) referenceFixture('r$i')]);
    await start(tester);
    expect(find.byKey(const ValueKey('identity_add_photo')), findsOneWidget);
    expect(find.text('Remove'), findsNWidgets(5));

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 50));
    container.dispose();
    api.identity = identityFixture(
        references: [for (var i = 0; i < 6; i++) referenceFixture('r$i')]);
    await start(tester);
    expect(find.byKey(const ValueKey('identity_add_photo')), findsNothing);
    expect(find.text('Remove'), findsNWidgets(6));
  });

  testWidgets('T6: an unconfirmed photo shows From your AI, Confirm, Remove',
      (tester) async {
    api.identity = identityFixture(
        references: [referenceFixture('ai1', ownerConfirmed: false)]);
    await start(tester);
    expect(find.text('From your AI'), findsOneWidget);
    expect(find.text('Confirm'), findsOneWidget);
    expect(find.text('Remove'), findsOneWidget);

    await tester.tap(find.text('Confirm'));
    await tester.pumpAndSettle();
    expect(api.calls, contains('POST confirm ai1'));
    expect(find.text('From your AI'), findsNothing);
    expect(find.text('Confirm'), findsNothing);
    expect(find.text('Remove'), findsOneWidget);
  });

  testWidgets('a confirmed photo is removed behind "Remove this photo?"',
      (tester) async {
    api.identity = identityFixture(references: [referenceFixture('r1')]);
    await start(tester);
    await tester.tap(find.text('Remove'));
    await tester.pumpAndSettle();
    expect(find.text('Remove this photo?'), findsOneWidget);
    await tester.tap(find.text('Keep'));
    await tester.pumpAndSettle();
    expect(api.calls.where((c) => c.startsWith('DELETE')), isEmpty);

    await tester.tap(find.text('Remove'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(TextButton, 'Remove').last);
    await tester.pumpAndSettle();
    expect(api.calls, contains('DELETE r1'));
    expect(find.text('Remove'), findsNothing);
  });

  testWidgets('T7 (status half): name_call_recorded shows Recorded',
      (tester) async {
    api.identity = identityFixture(nameCallRecorded: true);
    await start(tester);
    expect(find.text('Recorded'), findsOneWidget);
    expect(find.text('Hold to record again'), findsOneWidget);
    expect(find.text('Hold to record'), findsNothing);
  });

  testWidgets('T8: flag false, the section is not on the screen',
      (tester) async {
    await start(tester, enabled: false);
    expect(find.text('Tell them apart'), findsNothing);
    expect(find.text('Reference photos'), findsNothing);
    expect(find.text('Name call'), findsNothing);
    expect(api.calls, isEmpty);
  });

  test('reference tiles ask the relay for a smaller copy', () {
    expect(
        referenceThumbUrl('https://api.wimzai.com/api/photos/abc.jpg'),
        'https://api.wimzai.com/api/photos/abc.jpg?edge=384');
    expect(referenceThumbUrl(null), isNull);
  });

  test('a dog_override_set push opens Home, where the banner is', () {
    expect(
        pushRouteFor({
          'type': 'alert',
          'dog_id': bezik.id,
          'kind': 'dog_override_set',
          'actor': 'connector:abc',
        }),
        '/home');
  });

  test('name call slot is name_call_<dog_id>', () {
    expect(nameCallSlotId(bezik.id), 'name_call_${bezik.id}');
  });

  test('reference photo: JPEG, long edge 1024, downscale only', () {
    Uint8List png(int w, int h) =>
        Uint8List.fromList(img.encodePng(img.Image(width: w, height: h)));
    final big = img.decodeJpg(encodeReferenceJpeg(png(3000, 1500))!)!;
    expect([big.width, big.height], [1024, 512]);
    final tall = img.decodeJpg(encodeReferenceJpeg(png(600, 2048))!)!;
    expect([tall.width, tall.height], [300, 1024]);
    final small = img.decodeJpg(encodeReferenceJpeg(png(640, 480))!)!;
    expect([small.width, small.height], [640, 480]);
    expect(encodeReferenceJpeg(Uint8List.fromList([1, 2, 3])), isNull);
  });
}
