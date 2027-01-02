import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:wakelock_plus/wakelock_plus.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../../../core/simulator/simulator_bridge.dart';
import '../../../core/simulator/simulator_page.dart';
import '../../../l10n/l10n.dart';
import '../../../theme/wimz_theme.dart';

/// Hosts the 3D product simulator. Open to everyone: no account, pairing or
/// robot is needed, and it reads none of the app's robot providers.
class SimulatorScreen extends StatefulWidget {
  const SimulatorScreen({super.key});

  static const String path = '/simulator';

  /// How many of these are on screen; the home screen's small 3D view closes
  /// while there is one.
  static final ValueNotifier<int> open = ValueNotifier<int>(0);

  @override
  State<SimulatorScreen> createState() => _SimulatorScreenState();
}

class _SimulatorScreenState extends State<SimulatorScreen>
    with WidgetsBindingObserver {
  final _page = SimulatorPage();
  StreamSubscription<SimulatorMessage>? _sub;
  EdgeInsets _insets = EdgeInsets.zero;
  bool _left = false;
  bool _counted = false;

  bool get _running =>
      _page.phase == SimulatorPhase.ready || _page.phase == SimulatorPhase.live;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _sub = _page.bridge.messages.listen(_onMessage);
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    unawaited(WakelockPlus.enable().catchError((Object _) {}));
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      // A phone has memory for one 3D view: the small one makes room first.
      _counted = true;
      SimulatorScreen.open.value++;
      _open();
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _sub?.cancel();
    _page.dispose();
    if (_counted) SimulatorScreen.open.value--;
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual,
        overlays: SystemUiOverlay.values);
    unawaited(WakelockPlus.disable().catchError((Object _) {}));
    super.dispose();
  }

  void _open() => unawaited(_page.open(
      {'lang': Localizations.localeOf(context).languageCode},
      WimzTheme.dark.scaffoldBackgroundColor));

  void _onMessage(SimulatorMessage m) {
    if (!mounted) return;
    switch (m.kind) {
      case 'ready':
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

  void _sendInsets() => _page.bridge.insets(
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
      unawaited(
          _page.ensureRunning().then((_) => _page.bridge.lifecycle(false)));
    } else if (state != AppLifecycleState.detached) {
      _page.bridge.lifecycle(true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        _running ? _page.bridge.back() : _leave();
      },
      child: Theme(
        data: WimzTheme.dark,
        child: Builder(
          builder: (context) => Scaffold(
            resizeToAvoidBottomInset: false,
            body: ListenableBuilder(
              listenable: _page,
              builder: (context, _) => Stack(
                fit: StackFit.expand,
                children: [
                  if (_page.web != null &&
                      _page.phase != SimulatorPhase.failed)
                    WebViewWidget(controller: _page.web!),
                  if (!_running && _page.phase != SimulatorPhase.failed)
                    ColoredBox(
                      color: Theme.of(context).scaffoldBackgroundColor,
                      child: const Center(child: CircularProgressIndicator()),
                    ),
                  if (_page.phase == SimulatorPhase.failed)
                    SimulatorUnavailable(onRetry: _open, onBack: _leave),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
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
