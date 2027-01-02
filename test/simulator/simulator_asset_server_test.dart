import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:wimz_app/core/simulator/simulator_asset_server.dart';
import 'package:wimz_app/core/simulator/simulator_page.dart';
import 'package:wimz_app/presentation/screens/simulator/simulator_screen.dart';

class _Bundle extends CachingAssetBundle {
  final loaded = <String>[];
  @override
  Future<ByteData> load(String key) async {
    loaded.add(key);
    final body = {
      'assets/simulator/index.html': '<!doctype html>hi',
      'assets/simulator/app/index-Ab_1.js': '0123456789',
      'assets/secret.txt': 'no',
    }[key];
    if (body == null) throw FlutterError('missing $key');
    return ByteData.sublistView(Uint8List.fromList(utf8.encode(body)));
  }
}

void main() {
  late SimulatorAssetServer server;
  late _Bundle bundle;
  late HttpClient http;

  setUp(() async {
    HttpOverrides.global = null;
    bundle = _Bundle();
    server = SimulatorAssetServer(bundle: bundle);
    await server.start();
    http = HttpClient();
  });
  tearDown(() async {
    http.close(force: true);
    await server.stop();
  });

  Future<(int, String, HttpHeaders)> get(Uri uri,
      {String method = 'GET', Map<String, String> headers = const {}}) async {
    final request = await http.openUrl(method, uri);
    headers.forEach((k, v) => request.headers.set(k, v));
    final response = await request.close();
    return (
      response.statusCode,
      await utf8.decodeStream(response),
      response.headers
    );
  }

  test('serves the page with a policy that allows no other host', () async {
    final (code, body, headers) = await get(server.page({'lang': 'ko'}));
    expect(code, 200);
    expect(body, contains('hi'));
    expect(headers.contentType?.mimeType, 'text/html');
    final csp = headers.value('content-security-policy')!;
    expect(csp, contains("default-src 'none'"));
    expect(csp, contains("connect-src 'self' data: blob:"));
    expect(csp, isNot(matches(RegExp(r"https?:|wss?:|\*|'unsafe-eval'"))));
  });

  test('listens on loopback only, behind a random path', () async {
    expect(server.baseUri.host, '127.0.0.1');
    expect(server.baseUri.path, matches(RegExp(r'^/[0-9a-f]{32}/$')));
    final other = SimulatorAssetServer(bundle: bundle);
    await other.start();
    expect(other.baseUri.path, isNot(server.baseUri.path));
    await other.stop();
    expect((await get(server.baseUri.replace(path: '/index.html'))).$1, 404);
    expect((await get(server.baseUri.replace(path: '/'))).$1, 404);
  });

  test('never leaves the simulator folder', () async {
    for (final p in [
      '../secret.txt',
      '%2e%2e/secret.txt',
      '..%2fsecret.txt',
      'app/..%2f..%2fsecret.txt',
      '.hidden',
      'app//x',
      'nope.js',
    ]) {
      final raw = Uri.parse('${server.baseUri}$p');
      expect((await get(raw)).$1, 404, reason: p);
    }
    expect(bundle.loaded, isNot(contains('assets/secret.txt')));
  });

  test('refuses other methods and foreign host names', () async {
    final page = server.page({});
    expect((await get(page, method: 'POST')).$1, 405);
    expect((await get(page, headers: {'host': 'evil.example'})).$1, 404);
  });

  test('answers byte ranges, which iOS needs for video', () async {
    final uri = server.baseUri.resolve('app/index-Ab_1.js');
    final (code, body, headers) =
        await get(uri, headers: {'range': 'bytes=2-4'});
    expect(code, 206);
    expect(body, '234');
    expect(headers.value('content-range'), 'bytes 2-4/10');
    expect((await get(uri, headers: {'range': 'bytes=7-'})).$2, '789');
    expect((await get(uri, headers: {'range': 'bytes=-3'})).$2, '789');
    expect((await get(uri, headers: {'range': 'bytes=5-99'})).$2, '56789');
    expect((await get(uri, headers: {'range': 'bytes=50-'})).$1, 416);
    expect((await get(uri, headers: {'range': 'junk'})).$2, '0123456789');
    expect((await get(uri, method: 'HEAD')).$2, isEmpty);
  });

  test('comes back on the same address after iOS takes the socket', () async {
    final before = server.baseUri;
    await server.stop();
    await server.ensureRunning();
    expect(server.baseUri, before);
    expect((await get(server.page({}))).$1, 200);
    await server.ensureRunning();
    expect(server.baseUri, before);
  });

  test('the WebView may only open simulator pages', () {
    final base = server.baseUri;
    expect(isSimulatorUrl(server.page({'a': 'b'}).toString(), base), isTrue);
    expect(isSimulatorUrl('about:blank', base), isTrue);
    for (final u in [
      'https://wimzai.com',
      'https://api.wimzai.com/ws/app',
      'http://192.168.4.1:8000/',
      'http://127.0.0.1:${base.port}/',
      'http://127.0.0.1:${base.port + 1}${base.path}',
      '$base../x',
      'http://x@127.0.0.1:${base.port}${base.path}',
      'javascript:alert(1)',
      'file:///etc/hosts',
    ]) {
      expect(isSimulatorUrl(u, base), isFalse, reason: u);
    }
  });
}
