import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';
import 'package:webview_flutter_wkwebview/webview_flutter_wkwebview.dart';

import '../utils/conn_trace.dart';
import 'simulator_asset_server.dart';
import 'simulator_bridge.dart';

/// closed → starting → ready (page runs) → live (a world is being drawn).
enum SimulatorPhase { closed, starting, ready, live, failed }

/// One WebView running the packaged simulator, with the local server that
/// feeds it and the message channel to it. Used full screen and, as a camera
/// picture, on the home screen of the demo.
class SimulatorPage extends ChangeNotifier {
  SimulatorPage();

  late final SimulatorBridge bridge =
      SimulatorBridge((js) => _web?.runJavaScript(js) ?? Future.value());
  late final StreamSubscription<SimulatorMessage> _sub =
      bridge.messages.listen(_onMessage);
  SimulatorAssetServer? _server;
  WebViewController? _web;
  Timer? _watchdog;
  int _visit = 0;
  bool _disposed = false;

  SimulatorPhase _phase = SimulatorPhase.closed;
  SimulatorPhase get phase => _phase;

  /// The page to show, or null while there is none.
  WebViewController? get web => _web;

  void _set(SimulatorPhase p) {
    if (_disposed || p == _phase) return;
    _phase = p;
    notifyListeners();
  }

  /// Load the page. [query] is documented in simulator/src/main.mts.
  Future<void> open(Map<String, String> query, Color background) async {
    await close();
    if (_disposed) return;
    _sub; // start listening before the page can speak
    final visit = ++_visit;
    bool gone() => _disposed || visit != _visit;
    _set(SimulatorPhase.starting);
    final server = _server = SimulatorAssetServer();
    try {
      await server.start();
      if (gone()) return await server.stop();
      final web = await _createController(background, server, visit);
      if (gone()) return await server.stop();
      _web = web;
      notifyListeners();
      _watchdog = Timer(const Duration(seconds: 20), () {
        if (!bridge.isReady) _fail(visit, 'page did not start');
      });
      await web.loadRequest(server.page({'host': 'app', ...query}));
    } catch (e) {
      _fail(visit, '$e');
    }
  }

  /// Drop the page at once, so its GPU memory and sound go with it.
  Future<void> close() async {
    _visit++;
    _watchdog?.cancel();
    bridge.reset();
    final web = _web, server = _server;
    _web = null;
    _server = null;
    _set(SimulatorPhase.closed);
    try {
      await web?.loadRequest(Uri.parse('about:blank'));
    } catch (_) {/* the view is already gone */}
    await server?.stop();
  }

  /// Phones stop local servers in the background; bring it back on return.
  Future<void> ensureRunning() async => _server?.ensureRunning();

  void _fail(int visit, String why) {
    if (_disposed || visit != _visit) return;
    _watchdog?.cancel();
    connTrace('simulator-fail', why);
    _set(SimulatorPhase.failed);
  }

  void _onMessage(SimulatorMessage m) {
    switch (m.kind) {
      case 'ready':
        _watchdog?.cancel();
        _set(SimulatorPhase.ready);
      case 'state':
        if (_phase == SimulatorPhase.ready) _set(SimulatorPhase.live);
      case 'session':
        if (m.data['env'] == null && _phase == SimulatorPhase.live) {
          _set(SimulatorPhase.ready);
        }
      case 'error':
        connTrace('simulator-page-error', '${m.data['message']}');
    }
  }

  Future<WebViewController> _createController(
      Color background, SimulatorAssetServer server, int visit) async {
    final PlatformWebViewControllerCreationParams params;
    if (WebViewPlatform.instance is WebKitWebViewPlatform) {
      params = WebKitWebViewControllerCreationParams(
        allowsInlineMediaPlayback: true,
        mediaTypesRequiringUserAction: const <PlaybackMediaTypes>{},
      );
    } else {
      params = const PlatformWebViewControllerCreationParams();
    }
    // The simulator needs no camera, microphone or any other permission.
    final web = WebViewController.fromPlatformCreationParams(params,
        onPermissionRequest: (request) => request.deny());
    await web.setJavaScriptMode(JavaScriptMode.unrestricted);
    await web.setBackgroundColor(background);
    await web.enableZoom(false);
    await web.addJavaScriptChannel('WimzBridge', onMessageReceived: (m) {
      if (visit == _visit) bridge.receive(m.message);
    });
    await web.setNavigationDelegate(NavigationDelegate(
      onNavigationRequest: (r) => isSimulatorUrl(r.url, server.baseUri)
          ? NavigationDecision.navigate
          : NavigationDecision.prevent,
      onWebResourceError: (e) {
        final lost =
            e.errorType == WebResourceErrorType.webContentProcessTerminated;
        if (lost || (e.isForMainFrame ?? false)) _fail(visit, e.description);
      },
    ));
    final platform = web.platform;
    if (platform is AndroidWebViewController) {
      await platform.setMediaPlaybackRequiresUserGesture(false);
      await platform.setAllowFileAccess(false);
    }
    return web;
  }

  @override
  void dispose() {
    if (_disposed) return;
    _disposed = true; // first: nobody is told about the closing
    unawaited(close());
    unawaited(_sub.cancel());
    unawaited(bridge.close());
    super.dispose();
  }
}

/// Only the simulator's own pages may open in the WebView.
@visibleForTesting
bool isSimulatorUrl(String url, Uri base) {
  if (url == 'about:blank') return true;
  final u = Uri.tryParse(url);
  return u != null &&
      u.scheme == base.scheme &&
      u.userInfo.isEmpty &&
      u.host == base.host &&
      u.port == base.port &&
      u.normalizePath().path.startsWith(base.path);
}
