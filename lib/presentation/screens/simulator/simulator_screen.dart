import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:wakelock_plus/wakelock_plus.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';
import 'package:webview_flutter_wkwebview/webview_flutter_wkwebview.dart';

import '../../../core/simulator/simulator_asset_server.dart';
import '../../../core/simulator/simulator_bridge.dart';
import '../../../core/utils/conn_trace.dart';
import '../../../l10n/l10n.dart';
import '../../../theme/wimz_theme.dart';

/// Hosts the 3D product simulator. Open to everyone: no account, pairing or
/// robot is needed, and it reads none of the app's robot providers.
class SimulatorScreen extends StatefulWidget {
  const SimulatorScreen({super.key});

  static const String path = '/simulator';

  @override
  State<SimulatorScreen> createState() => _SimulatorScreenState();
}

enum _Phase { starting, running, failed }

class _SimulatorScreenState extends State<SimulatorScreen>
    with WidgetsBindingObserver {
  final _server = SimulatorAssetServer();
  late final SimulatorBridge _bridge =
      SimulatorBridge((js) => _web?.runJavaScript(js) ?? Future.value());
  StreamSubscription<SimulatorMessage>? _sub;
  WebViewController? _web;
  _Phase _phase = _Phase.starting;
  Timer? _watchdog;
  EdgeInsets _insets = EdgeInsets.zero;
  bool _left = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _sub = _bridge.messages.listen(_onMessage);
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    unawaited(WakelockPlus.enable().catchError((Object _) {}));
    WidgetsBinding.instance.addPostFrameCallback((_) => _open());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _watchdog?.cancel();
    _sub?.cancel();
    unawaited(_bridge.close());
    // Drop the page at once so its GPU memory and audio go with it.
    unawaited(_web
            ?.loadRequest(Uri.parse('about:blank'))
            .catchError((Object _) {}) ??
        Future<void>.value());
    unawaited(_server.stop());
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual,
        overlays: SystemUiOverlay.values);
    unawaited(WakelockPlus.disable().catchError((Object _) {}));
    super.dispose();
  }

  Future<void> _open() async {
    if (!mounted) return;
    setState(() => _phase = _Phase.starting);
    _bridge.reset();
    final locale = Localizations.localeOf(context).languageCode;
    final background = WimzTheme.dark.scaffoldBackgroundColor;
    try {
      await _server.start();
      final web = _web ?? await _createController(background);
      if (!mounted) return;
      setState(() => _web = web);
      _watchdog?.cancel();
      _watchdog = Timer(const Duration(seconds: 20), () {
        if (!_bridge.isReady) _fail('page did not start');
      });
      await web.loadRequest(_server.page({'host': 'app', 'lang': locale}));
    } catch (e) {
      _fail('$e');
    }
  }

  Future<WebViewController> _createController(Color background) async {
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
    await web.addJavaScriptChannel('WimzBridge',
        onMessageReceived: (m) => _bridge.receive(m.message));
    await web.setNavigationDelegate(NavigationDelegate(
      onNavigationRequest: (r) => isSimulatorUrl(r.url, _server.baseUri)
          ? NavigationDecision.navigate
          : NavigationDecision.prevent,
      onWebResourceError: (e) {
        final lost =
            e.errorType == WebResourceErrorType.webContentProcessTerminated;
        if (lost || (e.isForMainFrame ?? false)) _fail(e.description);
      },
    ));
    final platform = web.platform;
    if (platform is AndroidWebViewController) {
      await platform.setMediaPlaybackRequiresUserGesture(false);
      await platform.setAllowFileAccess(false);
    }
    return web;
  }

  void _fail(String why) {
    _watchdog?.cancel();
    if (!mounted || _left) return;
    connTrace('simulator-fail', why);
    setState(() => _phase = _Phase.failed);
  }

  void _onMessage(SimulatorMessage m) {
    if (!mounted) return;
    switch (m.kind) {
      case 'ready':
        _watchdog?.cancel();
        setState(() => _phase = _Phase.running);
        _sendInsets();
      case 'exit':
        _leave();
      case 'cta':
        unawaited(launchUrl(Uri.parse('https://wimzai.com'),
            mode: LaunchMode.externalApplication));
      case 'haptic':
        switch (m.data['kind']) {
          case 'success':
            HapticFeedback.mediumImpact();
          case 'medium':
            HapticFeedback.lightImpact();
          default:
            HapticFeedback.selectionClick();
        }
      case 'error':
        connTrace('simulator-page-error', '${m.data['message']}');
    }
  }

  void _leave() {
    if (_left || !mounted) return;
    _left = true;
    if (context.canPop()) {
      context.pop();
    } else {
      context.go('/login'); // the router sends signed-in people on to /home
    }
  }

  void _sendInsets() => _bridge.insets(
      top: _insets.top,
      right: _insets.right,
      bottom: _insets.bottom,
      left: _insets.left);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final next = MediaQuery.viewPaddingOf(context);
    if (next != _insets) {
      _insets = next;
      _sendInsets();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      unawaited(_server.ensureRunning().then((_) => _bridge.lifecycle(false)));
    } else if (state != AppLifecycleState.detached) {
      _bridge.lifecycle(true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final web = _web;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        _phase == _Phase.running ? _bridge.back() : _leave();
      },
      child: Theme(
        data: WimzTheme.dark,
        child: Builder(
          builder: (context) => Scaffold(
            resizeToAvoidBottomInset: false,
            body: Stack(
              fit: StackFit.expand,
              children: [
                if (web != null && _phase != _Phase.failed)
                  WebViewWidget(controller: web),
                if (_phase == _Phase.starting)
                  ColoredBox(
                    color: Theme.of(context).scaffoldBackgroundColor,
                    child: const Center(child: CircularProgressIndicator()),
                  ),
                if (_phase == _Phase.failed)
                  SimulatorUnavailable(onRetry: _open, onBack: _leave),
              ],
            ),
          ),
        ),
      ),
    );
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

/// Shown when the page cannot start, for example on a very old WebView.
class SimulatorUnavailable extends StatelessWidget {
  const SimulatorUnavailable(
      {super.key, required this.onRetry, required this.onBack});

  final VoidCallback onRetry;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return ColoredBox(
      color: Theme.of(context).scaffoldBackgroundColor,
      child: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(l.simulatorUnavailableTitle,
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.titleLarge),
                const SizedBox(height: 8),
                Text(l.simulatorUnavailableBody, textAlign: TextAlign.center),
                const SizedBox(height: 20),
                FilledButton(
                    onPressed: onRetry, child: Text(l.simulatorTryAgain)),
                const SizedBox(height: 4),
                TextButton(onPressed: onBack, child: Text(l.simulatorBack)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
