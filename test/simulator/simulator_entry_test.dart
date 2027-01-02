import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:wimz_app/l10n/l10n.dart';
import 'package:wimz_app/presentation/screens/auth/login_screen.dart';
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

  for (final locale in const [Locale('en'), Locale('ko')]) {
    testWidgets('signed-out login screen opens the 3D demo in $locale',
        (tester) async {
      SharedPreferences.setMockInitialValues({});
      tester.view
        ..physicalSize = const Size(320, 568)
        ..devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final router = GoRouter(initialLocation: '/login', routes: [
        GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
        GoRoute(
            path: SimulatorScreen.path,
            builder: (_, __) => const Text('SIMULATOR')),
      ]);
      await tester.pumpWidget(ProviderScope(
          child: MaterialApp.router(
        locale: locale,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        routerConfig: router,
      )));
      await tester.pump(const Duration(milliseconds: 500));
      final button = find.text(lookupAppLocalizations(locale).loginTry3dDemo);
      await tester.ensureVisible(button);
      await tester.pump(const Duration(milliseconds: 300));
      await tester.tap(button);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(find.text('SIMULATOR'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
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
