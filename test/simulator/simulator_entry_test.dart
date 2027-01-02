import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wimz_app/l10n/l10n.dart';
import 'package:wimz_app/presentation/screens/simulator/simulator_screen.dart';

void main() {
  for (final locale in const [Locale('en'), Locale('ko')]) {
    for (final size in const [Size(844, 390), Size(320, 568)]) {
      testWidgets('unavailable screen fits $size in $locale', (tester) async {
        tester.view
          ..physicalSize = size
          ..devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        var retry = 0, back = 0;
        await tester.pumpWidget(MaterialApp(
          locale: locale,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(
              body: SimulatorUnavailable(
                  onRetry: () => retry++, onBack: () => back++)),
        ));
        expect(tester.takeException(), isNull);
        await tester.tap(find.byType(FilledButton));
        await tester.tap(find.byType(TextButton));
        expect((retry, back), (1, 1));
      });
    }
  }

  test('every built file is bundled and every bundled folder exists', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    final root = Directory('assets/simulator');
    expect(root.existsSync(), isTrue,
        reason: 'run `npm run build` in simulator/');
    expect(File('assets/simulator/index.html').existsSync(), isTrue);
    for (final f in root.listSync(recursive: true).whereType<File>()) {
      final dir = '${f.parent.path.replaceAll(r'\', '/')}/';
      expect(pubspec, contains('- $dir'), reason: f.path);
    }
  });

  test('simulator strings exist in both languages', () {
    Map<String, dynamic> arb(String l) =>
        jsonDecode(File('lib/l10n/app_$l.arb').readAsStringSync())
            as Map<String, dynamic>;
    final en = arb('en'), ko = arb('ko');
    for (final k in en.keys.where((k) =>
        k.startsWith('simulator') ||
        k == 'loginTry3dDemo' ||
        k == 'loginSampleData')) {
      expect(ko[k], isNotNull, reason: k);
      expect(ko[k], isNot(en[k]), reason: k);
    }
  });
}
