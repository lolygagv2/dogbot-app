import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../../../core/simulator/simulator_page.dart';
import '../../../domain/providers/demo_robot_provider.dart';
import '../../../domain/providers/mode_provider.dart';
import '../../../l10n/l10n.dart';
import '../../screens/simulator/simulator_screen.dart';
import '../../theme/app_theme.dart';

/// The demo's camera picture: the simulated dogs, seen by the simulated WIM-Z.
/// Starts on tap like the real video, and never talks to a robot.
class DemoVideoView extends ConsumerStatefulWidget {
  const DemoVideoView({super.key});

  @override
  ConsumerState<DemoVideoView> createState() => _DemoVideoViewState();
}

class _DemoVideoViewState extends ConsumerState<DemoVideoView>
    with WidgetsBindingObserver {
  DemoRobot? _robot;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _robot = ref.read(demoRobotProvider);
    _robot?.configure(
      language: Localizations.localeOf(context).languageCode,
      background: context.wimz.brandInk,
    );
    // False while another tab or a full screen covers this one.
    _robot?.setVisible(TickerMode.of(context));
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _robot?.setForeground(true);
    } else if (state != AppLifecycleState.detached) {
      _robot?.setForeground(false);
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final robot = ref.watch(demoRobotProvider);
    if (robot == null) return const _Poster(children: [_DemoDriveButton()]);
    final asleep = ref.watch(robotAsleepProvider);
    final l = context.l10n;
    final w = context.wimz;
    return ListenableBuilder(
      listenable: robot,
      builder: (context, _) {
        final web = robot.page.web;
        final live = robot.isLive;
        return Stack(
          fit: StackFit.expand,
          children: [
            // Kept in the tree while it loads, hidden by the poster.
            if (web != null && robot.phase != SimulatorPhase.failed)
              IgnorePointer(child: WebViewWidget(controller: web)),
            if (asleep)
              _Message(icon: Icons.bedtime, text: l.webrtcAsleep)
            else if (robot.phase == SimulatorPhase.closed)
              _Poster(
                onTap: robot.connect,
                children: [
                  _Message(
                      icon: Icons.play_circle_outline,
                      text: l.webrtcTapToConnect,
                      clear: true),
                ],
              )
            else if (robot.phase == SimulatorPhase.failed)
              _Message(
                icon: Icons.error_outline,
                text: l.simulatorUnavailableTitle,
                action: ElevatedButton(
                    onPressed: robot.connect, child: Text(l.retry)),
              )
            else if (!live)
              _Poster(children: [
                _Message(text: l.webrtcConnectingVideo, clear: true, busy: true)
              ]),
            if (live && !asleep)
              Positioned(
                top: 16,
                right: 16,
                child: IgnorePointer(
                  child: Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: w.scrim(0.54),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(l.demoVideoSimulated,
                        style: TextStyle(color: w.onVideo, fontSize: 11)),
                  ),
                ),
              ),
            const _DemoDriveButton(),
            if (live && !asleep)
              Positioned(
                bottom: 16,
                right: 16,
                child: Tooltip(
                  message: robot.sound ? l.audioMuteMute : l.audioMuteUnmute,
                  child: Material(
                    color: w.scrim(0.54),
                    borderRadius: BorderRadius.circular(8),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(8),
                      onTap: () {
                        HapticFeedback.lightImpact();
                        robot.toggleSound();
                      },
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Icon(
                            robot.sound ? Icons.volume_up : Icons.volume_off,
                            color: w.onVideo,
                            size: 20),
                      ),
                    ),
                  ),
                ),
              ),
          ],
        );
      },
    );
  }
}

/// Opens the full 3D game.
class _DemoDriveButton extends StatelessWidget {
  const _DemoDriveButton();

  @override
  Widget build(BuildContext context) {
    final w = context.wimz;
    return Align(
      alignment: Alignment.bottomLeft,
      child: Padding(
        padding: const EdgeInsets.all(16),
        // White on the picture; the screen's gold belongs to Treat.
        child: FilledButton.icon(
          onPressed: () => context.push(SimulatorScreen.path),
          icon: const Icon(Icons.sports_esports, size: 20),
          label: Text(context.l10n.demoDrive),
          style: FilledButton.styleFrom(
            backgroundColor: w.onVideo,
            foregroundColor: w.brandInk,
            minimumSize: const Size(0, 44),
          ),
        ),
      ),
    );
  }
}

/// A still of the apartment, dimmed so text on it is readable.
class _Poster extends StatelessWidget {
  const _Poster({required this.children, this.onTap});
  final List<Widget> children;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final w = context.wimz;
    return ColoredBox(
      color: w.brandInk,
      child: Stack(
        fit: StackFit.expand,
        children: [
          Image.asset('assets/simulator/media/apartment.webp',
              fit: BoxFit.cover,
              excludeFromSemantics: true,
              errorBuilder: (_, __, ___) => const SizedBox.shrink()),
          ColoredBox(color: w.scrim(0.5)),
          if (onTap != null)
            Material(
              type: MaterialType.transparency,
              child: InkWell(onTap: onTap),
            ),
          ...children,
        ],
      ),
    );
  }
}

class _Message extends StatelessWidget {
  const _Message(
      {this.icon,
      required this.text,
      this.action,
      this.clear = false,
      this.busy = false});
  final IconData? icon;
  final String text;
  final Widget? action;

  /// Drawn on a picture: no background, and taps go through to it.
  final bool clear;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final w = context.wimz;
    final column = Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (busy) CircularProgressIndicator(color: w.onVideo),
          if (icon != null) Icon(icon, color: w.onVideo, size: 48),
          const SizedBox(height: 12),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Text(text,
                textAlign: TextAlign.center,
                style: TextStyle(color: w.onVideo)),
          ),
          if (action != null) ...[const SizedBox(height: 12), action!],
          const SizedBox(height: 28), // clear of the button below
        ],
      ),
    );
    return clear
        ? IgnorePointer(child: column)
        : ColoredBox(color: w.brandInk, child: column);
  }
}
