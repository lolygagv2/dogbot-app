import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart' show FlutterError, visibleForTesting;
import 'package:flutter/services.dart';

/// Serves the bundled 3D simulator to the app's own WebView over loopback.
///
/// Why a server: WebGL pages need `fetch`, module scripts, WebAssembly and
/// workers, which neither platform allows from `file://` pages.
///
/// What it can do is deliberately small: it listens on 127.0.0.1 only, on a
/// random port, behind a random path, answers GET and HEAD only, and serves
/// nothing but files under `assets/simulator/`. The content policy it sends
/// stops the page from contacting any other host, so the simulator cannot
/// reach a robot or the relay even by mistake.
class SimulatorAssetServer {
  SimulatorAssetServer({AssetBundle? bundle, Random? random})
      : _bundle = bundle ?? rootBundle,
        _token = _makeToken(random ?? Random.secure());

  static const String root = 'assets/simulator/';

  static const String contentPolicy = "default-src 'none'; "
      "script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; "
      "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
      "media-src 'self' blob:; connect-src 'self' data: blob:; "
      "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

  final AssetBundle _bundle;
  final String _token;
  HttpServer? _server;
  int? _port;

  static String _makeToken(Random r) => List.generate(
      16, (_) => r.nextInt(256).toRadixString(16).padLeft(2, '0')).join();

  bool get isRunning => _server != null;

  /// Base address of the page. Only valid after [start].
  Uri get baseUri => Uri.parse('http://127.0.0.1:$_port/$_token/');

  Uri page(Map<String, String> query) =>
      baseUri.resolve('index.html').replace(queryParameters: query);

  Future<void> start() async {
    if (_server != null) return;
    // Keep the port across a restart so an open page keeps working.
    HttpServer server;
    try {
      server = await HttpServer.bind(InternetAddress.loopbackIPv4, _port ?? 0);
    } on SocketException {
      server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    }
    server.autoCompress = false;
    _server = server;
    _port = server.port;
    server.listen(
      (request) => unawaited(_handle(request)),
      onError: (_) {},
      onDone: () {
        if (identical(_server, server)) _server = null;
      },
    );
  }

  /// iOS may reclaim a listening socket while the app is suspended. Check it
  /// is still answering and bring it back on the same address if not.
  Future<void> ensureRunning() async {
    if (_server != null) {
      try {
        final socket = await Socket.connect(
            InternetAddress.loopbackIPv4, _port!,
            timeout: const Duration(seconds: 1));
        socket.destroy();
        return;
      } on SocketException {
        await stop();
      }
    }
    await start();
  }

  Future<void> stop() async {
    final server = _server;
    _server = null;
    await server?.close(force: true);
  }

  /// The bundle key for a request path, or null when it is not ours to serve.
  @visibleForTesting
  String? assetKey(Uri uri) {
    final List<String> parts;
    try {
      parts = uri.pathSegments;
    } on FormatException {
      return null;
    }
    if (parts.length < 2 || parts.first != _token) return null;
    final rest = parts.sublist(1);
    final valid = RegExp(r'^[A-Za-z0-9_][A-Za-z0-9._-]*$');
    if (rest.length == 1 && rest.first.isEmpty) return '${root}index.html';
    if (!rest.every((s) => valid.hasMatch(s) && !s.contains('..'))) return null;
    return root + rest.join('/');
  }

  static String mimeOf(String path) {
    switch (path.substring(path.lastIndexOf('.') + 1)) {
      case 'html':
        return 'text/html; charset=utf-8';
      case 'js':
        return 'text/javascript; charset=utf-8';
      case 'css':
        return 'text/css; charset=utf-8';
      case 'json':
        return 'application/json';
      case 'wasm':
        return 'application/wasm';
      case 'webp':
        return 'image/webp';
      case 'png':
        return 'image/png';
      case 'mp3':
        return 'audio/mpeg';
      case 'mp4':
        return 'video/mp4';
      case 'glb':
        return 'model/gltf-binary';
      default:
        return 'application/octet-stream';
    }
  }

  Future<void> _handle(HttpRequest request) async {
    final response = request.response;
    try {
      // A name other than ours in Host means a DNS trick, not our WebView.
      final hostOk = request.headers.host == '127.0.0.1';
      final key = hostOk ? assetKey(request.uri) : null;
      if (request.method != 'GET' && request.method != 'HEAD') {
        response.statusCode = HttpStatus.methodNotAllowed;
        return;
      }
      ByteData? data;
      if (key != null) {
        try {
          data = await _bundle.load(key);
        } on FlutterError {
          data = null;
        }
      }
      if (key == null || data == null) {
        response.statusCode = HttpStatus.notFound;
        return;
      }
      final bytes = data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes);
      final headers = response.headers
        ..set(HttpHeaders.contentTypeHeader, mimeOf(key))
        ..set(HttpHeaders.cacheControlHeader, 'no-store')
        ..set(HttpHeaders.acceptRangesHeader, 'bytes')
        ..set('X-Content-Type-Options', 'nosniff')
        ..set('Referrer-Policy', 'no-referrer');
      if (key.endsWith('.html')) {
        headers.set('Content-Security-Policy', contentPolicy);
      }
      // iOS plays video only from servers that answer byte ranges.
      final range = parseRange(
          request.headers.value(HttpHeaders.rangeHeader), bytes.length);
      var body = bytes;
      if (range != null) {
        if (range.start >= bytes.length) {
          response.statusCode = HttpStatus.requestedRangeNotSatisfiable;
          headers.set(HttpHeaders.contentRangeHeader, 'bytes */${bytes.length}');
          return;
        }
        response.statusCode = HttpStatus.partialContent;
        headers.set(HttpHeaders.contentRangeHeader,
            'bytes ${range.start}-${range.end - 1}/${bytes.length}');
        body = Uint8List.sublistView(bytes, range.start, range.end);
      }
      response.contentLength = body.length;
      if (request.method == 'GET') response.add(body);
    } catch (_) {
      // The page went away mid-request; nothing to answer.
    } finally {
      try {
        await response.close();
      } catch (_) {/* already closed */}
    }
  }

  /// One `bytes=a-b` range as [start, end), or null for the whole file.
  @visibleForTesting
  static ({int start, int end})? parseRange(String? header, int length) {
    final m = RegExp(r'^bytes=(\d*)-(\d*)$').firstMatch(header ?? '');
    if (m == null || (m[1]!.isEmpty && m[2]!.isEmpty)) return null;
    if (m[1]!.isEmpty) {
      final tail = min(int.parse(m[2]!), length);
      return (start: length - tail, end: length);
    }
    final start = int.parse(m[1]!);
    final end = m[2]!.isEmpty ? length : min(int.parse(m[2]!) + 1, length);
    return end <= start && start < length ? null : (start: start, end: end);
  }
}
