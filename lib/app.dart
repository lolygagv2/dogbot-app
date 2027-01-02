import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'core/network/dio_client.dart';
import 'core/network/websocket_client.dart';
import 'core/services/local_connection_service.dart';
import 'core/services/wifi_binder.dart';
import 'l10n/l10n.dart';
import 'domain/providers/auth_provider.dart';
import 'domain/providers/connection_provider.dart';
import 'domain/providers/locale_provider.dart';
import 'domain/providers/control_provider.dart';
import 'domain/providers/network_state_provider.dart';
import 'domain/providers/notifications_provider.dart';
import 'domain/providers/settings_provider.dart';
import 'domain/providers/video_transport_provider.dart';
import 'data/models/notification_event.dart' show attachmentBaseUrl;
import 'domain/providers/device_provider.dart';
import 'domain/providers/foreground_push_provider.dart';
import 'domain/providers/l10n_provider.dart';
import 'domain/providers/paired_devices_provider.dart';
import 'domain/providers/mode_provider.dart';
import 'domain/providers/push_provider.dart';
import 'domain/providers/voice_commands_provider.dart';
import 'domain/providers/webrtc_provider.dart';
import 'presentation/screens/auth/forgot_password_screen.dart';
import 'presentation/screens/auth/login_screen.dart';
import 'presentation/screens/simulator/simulator_screen.dart';
import 'presentation/widgets/demo/demo_home_scope.dart';
import 'presentation/screens/splash_screen.dart';
import 'presentation/screens/home/home_screen.dart';
import 'presentation/screens/drive/drive_screen.dart';
import 'presentation/screens/missions/missions_screen.dart';
import 'presentation/screens/missions/mission_detail_screen.dart';
import 'presentation/screens/programs/program_detail_screen.dart';
import 'presentation/screens/coach/coach_screen.dart';
import 'presentation/widgets/notifications/attachment_thumb.dart';
import 'presentation/widgets/notifications/push_banner_host.dart';
import 'presentation/screens/history/history_screen.dart';
import 'presentation/screens/settings/settings_screen.dart';
import 'presentation/screens/settings/device_pairing_screen.dart';
import 'presentation/screens/settings/controller_pairing_screen.dart';
import 'presentation/screens/settings/connection_diagnostics_screen.dart';
import 'presentation/screens/settings/connected_ai_screen.dart';
import 'presentation/screens/settings/sounds_screen.dart';
import 'presentation/screens/settings/smart_plug_detail_screen.dart';
import 'presentation/screens/settings/smart_plug_setup_screen.dart';
import 'presentation/screens/audio/song_upload_screen.dart';
import 'presentation/screens/demo/demo_view_screen.dart';
import 'presentation/screens/dev/ui_previews.dart';
import 'presentation/screens/settings/notification_preferences_screen.dart';
import 'presentation/screens/notifications/notifications_screen.dart';
import 'presentation/screens/dog_profile/dog_profile_screen.dart';
import 'presentation/screens/dog_profile/add_dog_screen.dart';
import 'presentation/screens/dog_profile/edit_dog_screen.dart';
import 'presentation/screens/gallery/photo_gallery_screen.dart';
import 'presentation/screens/voice/voice_setup_screen.dart';
import 'presentation/screens/scheduler/scheduler_screen.dart';
import 'presentation/screens/scheduler/schedule_edit_screen.dart';
import 'presentation/theme/app_theme.dart';
import 'core/services/push_routes.dart';
import 'core/utils/conn_trace.dart';
import 'data/models/treat_refusal.dart';
import 'presentation/widgets/status/treat_refusal_message.dart';

/// Navigation tab enum
enum NavTab {
  home,
  dogs,
  missions,
  gallery,
  activity,
  settings,
}

/// Key for the navigator in the shell
final _rootNavigatorKey = GlobalKey<NavigatorState>();

/// Paths reachable while signed out. Anything else is bounced to /login
/// by the router's redirect guard when authProvider says !isAuthenticated.
const _publicPaths = <String>{
  '/',
  '/login',
  '/demo',
  '/forgot-password',
  SimulatorScreen.path,
};

/// Builds the app router. Lives inside [_WimzAppState] so the redirect can
/// read the current auth state from Riverpod. [refreshListenable] is bumped
/// whenever authProvider's identity-affecting fields change so GoRouter
/// re-evaluates redirects — without it, a logout() call while sitting on
/// /home would leave the user stranded watching "Reconnecting…".
GoRouter _buildRouter(WidgetRef ref, Listenable refreshListenable) => GoRouter(
  navigatorKey: _rootNavigatorKey,
  initialLocation: '/',
  refreshListenable: refreshListenable,
  redirect: (context, state) {
    final auth = ref.read(authProvider);
    final path = state.uri.path;
    // While silent re-auth is in flight, stay on splash. The splash screen
    // does the routing once bootstrapping completes.
    if (auth.bootstrapping) {
      return path == '/' ? null : '/';
    }
    // Gate /login on isAuthenticated: an already-signed-in user shouldn't
    // see the login screen.
    if (path == '/login' && auth.isAuthenticated) {
      return '/home';
    }
    // Protected-route guard: anyone hitting a non-public path while signed
    // out gets bounced to /login. Pairs with logout(notice:) — the notice
    // survives the auth-state reset so /login can explain the bounce.
    //
    // Build 111: local-AP and demo mode never authenticate against the relay
    // (setLocalConnected()/enableDemoMode() touch connectionProvider, not
    // authProvider), but they are legitimately connected and MUST be allowed
    // onto protected routes. The Build 99 guard didn't account for them, so
    // "Connect to Robot" and "Demo Mode" both navigated to /home and were
    // instantly bounced back to /login — the user could never get past the
    // login screen (and the stuck "Connecting…" spinner made it look frozen).
    if (!auth.isAuthenticated && !_publicPaths.contains(path)) {
      final inDemoMode = ref.read(connectionProvider).isDemoMode;
      final inLocalMode = ref.read(settingsProvider).localModeEnabled;
      if (!inDemoMode && !inLocalMode) {
        return '/login';
      }
    }
    // Demo: there is no robot to drive or coach, so these open the 3D game.
    if ((path == '/drive' || path == '/coach') &&
        ref.read(connectionProvider).isDemoMode) {
      return SimulatorScreen.path;
    }
    return null;
  },
  routes: [
    // Splash / silent re-auth gate (initial location)
    GoRoute(
      path: '/',
      builder: (context, state) => const SplashScreen(),
    ),

    // Login screen (no bottom nav)
    GoRoute(
      path: '/login',
      builder: (context, state) => const LoginScreen(),
    ),

    // Demo mode entry point
    GoRoute(
      path: '/demo',
      builder: (context, state) => const _DemoModeEntry(),
    ),

    // 3D product simulator (public, full screen, no robot involved)
    GoRoute(
      path: SimulatorScreen.path,
      builder: (context, state) => const SimulatorScreen(),
    ),

    // Password recovery (public — reachable while signed out)
    GoRoute(
      path: '/forgot-password',
      builder: (context, state) {
        final extra = state.extra as Map<String, dynamic>?;
        return ForgotPasswordScreen(
          initialEmail: extra?['email'] as String?,
        );
      },
    ),

    // Main app shell with bottom navigation.
    //
    // Build 100: switched from ShellRoute → StatefulShellRoute.indexedStack so
    // tab widget trees stay MOUNTED when the user switches tabs. The previous
    // ShellRoute disposed HomeScreen on every nav-away, which destroyed the
    // iOS RTCVideoView platform-view; the renderer's MediaStream survived in
    // the provider, but rebinding the native texture cost 1–5s of black-screen
    // on every return to /home. IndexedStack keeps every branch's tree alive
    // so the texture binding is never torn down.
    StatefulShellRoute.indexedStack(
      builder: (context, state, navigationShell) =>
          MainShell(navigationShell: navigationShell),
      branches: [
        // Branch 0 — Home tab
        StatefulShellBranch(routes: [
          GoRoute(
            path: '/home',
            pageBuilder: (context, state) => const NoTransitionPage(
              child: DemoHomeScope(child: HomeScreen()),
            ),
          ),
        ]),

        // Branch 1 — Dogs tab
        StatefulShellBranch(routes: [
          GoRoute(
            path: '/dogs',
            pageBuilder: (context, state) => const NoTransitionPage(
              child: DogsListScreen(),
            ),
            routes: [
              // Add dog route - must be before :id to avoid conflict
              GoRoute(
                path: 'add',
                builder: (context, state) {
                  final arucoId = int.tryParse(
                    state.uri.queryParameters['arucoId'] ?? '',
                  );
                  return AddDogScreen(initialArucoId: arucoId);
                },
              ),
              GoRoute(
                path: ':id',
                builder: (context, state) => DogProfileScreen(
                  dogId: state.pathParameters['id'],
                ),
                routes: [
                  GoRoute(
                    path: 'voice',
                    builder: (context, state) => VoiceSetupScreen(
                      dogId: state.pathParameters['id'],
                    ),
                  ),
                ],
              ),
            ],
          ),
        ]),

        // Branch 2 — Missions tab (also serves /programs since they share a screen)
        StatefulShellBranch(routes: [
          GoRoute(
            path: '/missions',
            pageBuilder: (context, state) => const NoTransitionPage(
              child: MissionsScreen(),
            ),
            routes: [
              GoRoute(
                path: ':id',
                builder: (context, state) => MissionDetailScreen(
                  missionId: state.pathParameters['id']!,
                ),
              ),
            ],
          ),
          GoRoute(
            path: '/programs',
            pageBuilder: (context, state) => const NoTransitionPage(
              child: MissionsScreen(),
            ),
            routes: [
              GoRoute(
                path: ':id',
                builder: (context, state) => ProgramDetailScreen(
                  programId: state.pathParameters['id']!,
                ),
              ),
            ],
          ),
        ]),

        // Branch 3 — Photo Gallery
        StatefulShellBranch(routes: [
          GoRoute(
            path: '/gallery',
            pageBuilder: (context, state) => const NoTransitionPage(
              child: PhotoGalleryScreen(),
            ),
          ),
        ]),

        // Branch 4 — Activity / Notifications
        StatefulShellBranch(routes: [
          GoRoute(
            path: '/activity',
            pageBuilder: (context, state) => const NoTransitionPage(
              child: NotificationsScreen(),
            ),
          ),
        ]),

        // Branch 5 — Settings
        StatefulShellBranch(routes: [
          GoRoute(
            path: '/settings',
            // `?focus=treat_limit` (push "Treat limit raised", brief
            // 2026-11-09 §5) scrolls to + highlights the Daily treat limit.
            pageBuilder: (context, state) => NoTransitionPage(
              child: SettingsScreen(
                focus: state.uri.queryParameters['focus'],
              ),
            ),
            routes: [
              GoRoute(
                path: 'notifications',
                builder: (context, state) =>
                    const NotificationPreferencesScreen(),
              ),
              GoRoute(
                path: 'connection-diagnostics',
                builder: (context, state) =>
                    const ConnectionDiagnosticsScreen(),
              ),
              GoRoute(
                path: 'ui-previews',
                builder: (context, state) => const UiPreviewHubScreen(),
              ),
              // AI Summit demo slice (2026-11-05): leaf screens under
              // Settings — no new navigation levels.
              GoRoute(
                path: 'connected-ai',
                builder: (context, state) => const ConnectedAiScreen(),
              ),
              GoRoute(
                path: 'sounds',
                builder: (context, state) => const SoundsScreen(),
              ),
              // Calming diffuser plug (Settings → Silent Guardian).
              GoRoute(
                path: 'smart-plug',
                builder: (context, state) => const SmartPlugDetailScreen(),
              ),
              GoRoute(
                path: 'smart-plug/setup',
                builder: (context, state) {
                  final extra = state.extra;
                  return SmartPlugSetupScreen(
                    fromDetail: extra is Map && extra['fromDetail'] == true,
                  );
                },
              ),
            ],
          ),
        ]),
      ],
    ),

    // Song upload (phone → robot), full screen
    GoRoute(
      path: '/song-upload',
      builder: (context, state) => const SongUploadScreen(),
    ),

    // Demo view (screen-mirror layout), full screen, no bottom nav
    GoRoute(
      path: '/demo-view',
      builder: (context, state) => const DemoViewScreen(),
    ),

    // Drive screen (full screen, no bottom nav)
    GoRoute(
      path: '/drive',
      builder: (context, state) => const DriveScreen(),
    ),

    // Coach mode screen (full screen, no bottom nav)
    GoRoute(
      path: '/coach',
      builder: (context, state) => const CoachScreen(),
    ),

    // Training history screen
    GoRoute(
      path: '/history',
      builder: (context, state) {
        final extra = state.extra as Map<String, dynamic>?;
        final dogId = extra?['dogId'] as String?;
        return HistoryScreen(dogId: dogId);
      },
    ),

    // Scheduler screens
    GoRoute(
      path: '/scheduler',
      builder: (context, state) => const SchedulerScreen(),
      routes: [
        GoRoute(
          path: 'new',
          builder: (context, state) => const ScheduleEditScreen(),
        ),
        GoRoute(
          path: ':id',
          builder: (context, state) => ScheduleEditScreen(
            scheduleId: state.pathParameters['id'],
          ),
        ),
      ],
    ),

    // Device pairing screen
    GoRoute(
      path: '/device-pairing',
      builder: (context, state) => const DevicePairingScreen(),
    ),

    // Xbox / game controller pairing (robot-hosted Bluetooth)
    GoRoute(
      path: '/controller-pairing',
      builder: (context, state) => const ControllerPairingScreen(),
    ),

    // Voice commands setup (standalone route from settings or dog profile)
    GoRoute(
      path: '/voice-setup',
      builder: (context, state) {
        final extra = state.extra as Map<String, dynamic>?;
        final dogId = extra?['dogId'] as String?;
        return VoiceSetupScreen(dogId: dogId);
      },
    ),

    // Dog profile detail (can also be accessed directly)
    GoRoute(
      path: '/dog/:id',
      builder: (context, state) => DogProfileScreen(
        dogId: state.pathParameters['id'],
      ),
      routes: [
        GoRoute(
          path: 'edit',
          builder: (context, state) => EditDogScreen(
            dogId: state.pathParameters['id']!,
          ),
        ),
      ],
    ),
  ],
);

/// Main shell with bottom navigation.
///
/// Build 100: now hosts a [StatefulNavigationShell] from
/// StatefulShellRoute.indexedStack. The shell internally uses IndexedStack so
/// every branch's widget tree stays mounted between tab switches — critical
/// for the home tab's WebRTC video, whose iOS native texture would otherwise
/// re-bind on every return (1–5s black-screen).
class MainShell extends ConsumerWidget {
  final StatefulNavigationShell navigationShell;

  const MainShell({super.key, required this.navigationShell});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final unreadCount = ref.watch(unreadCountProvider);
    final connState = ref.watch(connectionProvider);

    // Show snackbar when rate-limited by relay
    ref.listen(rateLimitProvider, (previous, next) {
      next.whenData((message) {
        if (context.mounted) {
          ScaffoldMessenger.of(context).hideCurrentSnackBar();
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              // Theme (inverse-surface) snackbar; warning icon + text.
              content: Row(
                children: [
                  Icon(Icons.warning_amber_rounded,
                      color: Theme.of(context).colorScheme.onInverseSurface,
                      size: 20),
                  const SizedBox(width: 8),
                  Expanded(child: Text(context.l10n.appRateLimited)),
                ],
              ),
              behavior: SnackBarBehavior.floating,
              duration: const Duration(seconds: 3),
            ),
          );
        }
      });
    });

    // Robot refused a treat (daily cap / rate / window — brief 2026-11-09
    // §7): say why, wherever the Treat button lives (home quick actions,
    // drive screen).
    ref.listen(treatRefusalProvider, (previous, next) {
      next.whenData((r) {
        if (!context.mounted) return;
        connTrace('treat-refused',
            '${r.code} used=${r.used} cap=${r.cap} resets=${r.resetsAt}');
        ScaffoldMessenger.of(context).hideCurrentSnackBar();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            // Theme (inverse-surface) snackbar; warning icon + text.
            content: Row(
              children: [
                Icon(Icons.warning_amber_rounded,
                    color: Theme.of(context).colorScheme.onInverseSurface,
                    size: 20),
                const SizedBox(width: 8),
                Expanded(child: Text(treatRefusalMessage(context, r))),
              ],
            ),
            behavior: SnackBarBehavior.floating,
            duration: const Duration(seconds: 4),
            action: r.code == TreatRefusal.capReached
                ? SnackBarAction(
                    label: context.l10n.settings,
                    textColor: Theme.of(context).colorScheme.onInverseSurface,
                    onPressed: () => context.go(kSettingsTreatLimitRoute),
                  )
                : null,
          ),
        );
      });
    });

    // A command the robot refused as "expired" (reached it too late).
    ref.listen(commandExpiredProvider, (previous, next) {
      next.whenData((command) {
        if (!context.mounted) return;
        connTrace('cmd-expired', command);
        ScaffoldMessenger.of(context).hideCurrentSnackBar();
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Row(
              children: [
                Icon(Icons.warning_amber_rounded,
                    color: Theme.of(context).colorScheme.onInverseSurface,
                    size: 20),
                const SizedBox(width: 8),
                Expanded(child: Text(context.l10n.cmdErrRobotBusy)),
              ],
            ),
            behavior: SnackBarBehavior.floating,
            duration: const Duration(seconds: 4),
          ),
        );
      });
    });

    // Branch index is owned by the shell itself; no path parsing needed.
    final currentIndex = navigationShell.currentIndex;

    // Show reconnecting banner when connection lost with saved host (not demo mode)
    final showReconnecting = !connState.isDemoMode &&
        connState.host != null &&
        (connState.status == ConnectionStatus.connecting ||
         connState.status == ConnectionStatus.error);

    return Scaffold(
      body: Stack(
        children: [
          navigationShell,
          if (showReconnecting)
            // Anchored to the bottom of the body (just above the nav bar) —
            // at the top it covered the video/status area users need to see.
            Positioned(
              bottom: 0,
              left: 0,
              right: 0,
              // Reconnecting banner: inverse-surface strip (like a
              // snackbar) with spinner + words; no orange wash.
              child: Material(
                color: Theme.of(context).colorScheme.inverseSurface,
                child: InkWell(
                  // A-BANNER: in local mode "retry" must retry the LOCAL
                  // connection — reconnect() would run the relay connect
                  // against the robot's IP (a dead end on the AP).
                  onTap: () {
                    if (ref.read(settingsProvider).localModeEnabled) {
                      ref
                          .read(localConnectionProvider.notifier)
                          .connectAuto()
                          .then((ok) {
                        if (!ok) return;
                        final local = ref.read(localConnectionProvider);
                        ref.read(connectionProvider.notifier).setLocalConnected(
                            local.robotIp ?? '192.168.4.1', local.port);
                      });
                    } else {
                      ref.read(connectionProvider.notifier).reconnect();
                    }
                  },
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            valueColor: AlwaysStoppedAnimation(
                                Theme.of(context).colorScheme.onInverseSurface),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Text(
                          context.l10n.appReconnecting,
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.onInverseSurface,
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const SizedBox(width: 16),
                        Text(
                          context.l10n.appTapToRetry,
                          style: TextStyle(
                            color: Theme.of(context)
                                .colorScheme
                                .onInverseSurface
                                .withValues(alpha: 0.7),
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
      bottomNavigationBar: Container(
        decoration: BoxDecoration(
          color: context.wimz.surface,
          border: Border(
            top: BorderSide(
              color: context.wimz.line,
              width: 1,
            ),
          ),
        ),
        child: SafeArea(
          child: SizedBox(
            height: 60,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: [
                _NavBarItem(
                  icon: Icons.home,
                  label: context.l10n.navHome,
                  isSelected: currentIndex == 0,
                  onTap: () => _goBranch(0),
                ),
                _NavBarItem(
                  icon: Icons.pets,
                  label: context.l10n.navDogs,
                  isSelected: currentIndex == 1,
                  onTap: () => _goBranch(1),
                ),
                _NavBarItem(
                  icon: Icons.flag,
                  label: context.l10n.navMissions,
                  isSelected: currentIndex == 2,
                  onTap: () => _goBranch(2),
                ),
                _NavBarItem(
                  icon: Icons.photo_library,
                  label: context.l10n.navPhotos,
                  isSelected: currentIndex == 3,
                  onTap: () => _goBranch(3),
                ),
                _NavBarItem(
                  icon: Icons.notifications,
                  label: context.l10n.navActivity,
                  isSelected: currentIndex == 4,
                  badgeCount: unreadCount,
                  onTap: () => _goBranch(4),
                ),
                _NavBarItem(
                  icon: Icons.settings,
                  label: context.l10n.settings,
                  isSelected: currentIndex == 5,
                  onTap: () => _goBranch(5),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// Switch to a branch. If the user taps the already-selected tab, reset that
  /// branch's nested stack back to its initial route (matches the previous
  /// `context.go('/home')` behavior, which collapsed pushed sub-routes).
  void _goBranch(int index) {
    navigationShell.goBranch(
      index,
      initialLocation: index == navigationShell.currentIndex,
    );
  }
}

/// Bottom navigation bar item
class _NavBarItem extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool isSelected;
  final int badgeCount;
  final VoidCallback onTap;

  const _NavBarItem({
    required this.icon,
    required this.label,
    required this.isSelected,
    this.badgeCount = 0,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    // Selected = ink, unselected = ink-muted (never gold).
    final w = context.wimz;
    final color = isSelected ? w.ink : w.inkMuted;

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: SizedBox(
        width: 64,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                Icon(icon, color: color, size: 24),
                if (badgeCount > 0)
                  Positioned(
                    right: -8,
                    top: -4,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                      // Unread count is information, not an error:
                      // primary (ink) pill with on-primary digits.
                      decoration: BoxDecoration(
                        color: Theme.of(context).colorScheme.primary,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      constraints: const BoxConstraints(minWidth: 16, minHeight: 16),
                      child: Text(
                        badgeCount > 99 ? '99+' : badgeCount.toString(),
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.onPrimary,
                          fontSize: 10,
                          fontWeight: FontWeight.bold,
                        ),
                        textAlign: TextAlign.center,
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              label,
              style: TextStyle(
                color: color,
                fontSize: 10,
                fontWeight: isSelected ? FontWeight.w600 : FontWeight.normal,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Demo mode entry - enables demo mode and navigates to home
class _DemoModeEntry extends ConsumerWidget {
  const _DemoModeEntry();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Enable demo mode and navigate to home
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(connectionProvider.notifier).enableDemoMode();
      context.go('/home');
    });

    return const Scaffold(
      body: Center(
        child: CircularProgressIndicator(),
      ),
    );
  }
}

class WimzApp extends ConsumerStatefulWidget {
  const WimzApp({super.key});

  @override
  ConsumerState<WimzApp> createState() => _WimzAppState();
}

class _WimzAppState extends ConsumerState<WimzApp> with WidgetsBindingObserver {
  /// B4: After this long in background, escalate from video-only pause (or
  /// any preserved state) to a full WebRTC teardown so we don't return to a
  /// half-dead PeerConnection on foreground.
  static const Duration _backgroundTeardownDelay = Duration(seconds: 30);
  Timer? _backgroundTeardownTimer;
  late final GoRouter _router;
  // Bumped whenever authProvider's identity-affecting fields change; drives
  // GoRouter.refreshListenable so a logout() (4001 or 401) immediately
  // re-evaluates redirects and bounces the user to /login.
  final ValueNotifier<int> _authRefresh = ValueNotifier<int>(0);
  ProviderSubscription<AuthState>? _authSub;
  ProviderSubscription<bool>? _localModeSub;
  ProviderSubscription<bool>? _demoModeSub;
  ProviderSubscription<String?>? _pushTargetSub;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _router = _buildRouter(ref, _authRefresh);
    _authSub = ref.listenManual<AuthState>(authProvider, (prev, next) {
      if (prev?.isAuthenticated != next.isAuthenticated ||
          prev?.bootstrapping != next.bootstrapping) {
        _authRefresh.value++;
        _consumePushTarget();
      }
    });
    // Push tap → route (brief 2026-11-09 §5). Consumed only once auth has
    // settled; the splash's own post-frame go('/home') would otherwise win.
    _pushTargetSub = ref.listenManual<String?>(
      pushNavigationTargetProvider,
      (prev, next) => _consumePushTarget(),
    );
    // Build 111: the redirect guard now also treats local-AP and demo mode as
    // "may access protected routes". Re-evaluate routing when EITHER toggles,
    // so exiting those modes (e.g. local→sign out) re-applies the guard. Keyed
    // on the specific flags — not on connection status — so the 2s status-check
    // churn can't trigger a redirect storm.
    _localModeSub = ref.listenManual<bool>(
      settingsProvider.select((s) => s.localModeEnabled),
      (prev, next) {
        if (prev != next) {
          _authRefresh.value++;
          // Leaving local-AP mode: release the Android WiFi pin so relay/remote
          // traffic (HTTPS to Lightsail) can route normally again. A process
          // still bound to the no-internet AP would fail every relay request.
          if (next == false) WifiBinder.unbind();
        }
      },
    );
    _demoModeSub = ref.listenManual<bool>(
      connectionProvider.select((c) => c.isDemoMode),
      (prev, next) {
        if (prev != next) _authRefresh.value++;
      },
    );
    // Build 104: instantiate the voice-commands auto-sync coordinator. It
    // subscribes to the WS state stream and re-pushes any unsynced
    // recordings the moment we go connected.
    ref.read(voiceCommandsAutoSyncProvider);

    // Build 146: instantiate the network-state cache eagerly — the relay
    // sends network_state ON connect, so a lazily-created listener would miss
    // the very breadcrumb (robot hotspot credentials) the offline prompt
    // depends on.
    ref.read(networkStateProvider);

    // Build 147 (robot brief 2026-07-27 §5b): instantiate the local video
    // transport arbiter eagerly so its local-connect listener is live before
    // the first video surface mounts — it auto-starts WebRTC in local mode
    // and owns the app-global MJPEG-fallback decision.
    ref.read(localVideoTransportProvider);

    // Push registration coordinator: registers the FCM device token with the
    // relay after login, re-syncs on preference/token changes, unregisters on
    // logout. Soft-disabled until firebase_options.dart holds real config.
    ref.read(pushSyncProvider);

    // Wire Dio's 401 callback so REST auth failures route through the same
    // logout(notice:) path as WS 4001. See dio_client.dart.
    DioClient.onUnauthorized = () {
      final auth = ref.read(authProvider);
      if (!auth.isAuthenticated) return;
      ref.read(authProvider.notifier).logout(
            notice: 'Your session expired — please sign in again.',
          );
    };
  }

  /// Navigate to the route a tapped push asked for, once the user is
  /// signed in and bootstrapping is over. Delayed one beat so it lands
  /// AFTER the splash's post-frame go('/home').
  void _consumePushTarget() {
    final target = ref.read(pushNavigationTargetProvider);
    if (target == null) return;
    final auth = ref.read(authProvider);
    if (auth.bootstrapping || !auth.isAuthenticated) return;
    ref.read(pushNavigationTargetProvider.notifier).state = null;
    Future.delayed(const Duration(milliseconds: 600), () {
      if (!mounted) return;
      connTrace('push-nav', target);
      _router.go(target);
      final media = ref.read(pushOpenMediaProvider);
      if (media != null) {
        ref.read(pushOpenMediaProvider.notifier).state = null;
        // After the route change has built.
        Future.delayed(const Duration(milliseconds: 400), () {
          if (mounted) _openPushMedia(media);
        });
      }
    });
  }

  /// Full-screen viewer (a dialog, not a route) for a push's still / clip.
  /// A sound alert also offers Start Silent Guardian (and, with no photo,
  /// is just that prompt).
  void _openPushMedia(ForegroundPush push) {
    final ctx = _rootNavigatorKey.currentContext;
    if (ctx == null || !push.opensOnTap) return;
    final token = ref.read(authProvider).token;
    connTrace('push-open-media',
        'kind=${push.kind} event=${push.eventId} image=${push.imageUrl != null} clip=${push.clipUrl != null}');

    if (!push.hasMedia) {
      showDialog<void>(
        context: ctx,
        builder: (d) => AlertDialog(
          title: push.title.isEmpty ? null : Text(push.title),
          content: Text(push.body.isNotEmpty ? push.body : (push.label ?? '')),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(d).pop(),
              child: Text(d.l10n.close),
            ),
            FilledButton(
              onPressed: () {
                Navigator.of(d).pop();
                _startGuardianFromAlert(push);
              },
              child: Text(d.l10n.alertStartSilentGuardian),
            ),
          ],
        ),
      );
      return;
    }

    // Alert pushes name no event, so there is no per-event photo endpoint:
    // ask for the relay-hosted still with the JWT first (EventStill falls
    // back to the bare URL). Never send the JWT to another host.
    final image = push.imageUrl;
    final relayHosted = image != null && image.startsWith(attachmentBaseUrl);
    final authed = push.photoUrl ?? (relayHosted ? image : null);
    final caption = push.label;
    showAttachmentViewer(
      ctx,
      imageUrl: push.imageUrl,
      clipUrl: push.clipUrl,
      authedImageUrl: token == null ? null : authed,
      imageHeaders: token == null ? null : {'Authorization': 'Bearer $token'},
      footer: (caption == null && !push.isSoundAlert)
          ? null
          : (v) => Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (caption != null)
                    Text(
                      caption,
                      textAlign: TextAlign.center,
                      style: TextStyle(color: v.wimz.onVideo, fontSize: 15),
                    ),
                  if (push.isSoundAlert) ...[
                    const SizedBox(height: 12),
                    FilledButton.icon(
                      icon: const Icon(Icons.shield_outlined),
                      label: Text(v.l10n.alertStartSilentGuardian),
                      onPressed: () {
                        Navigator.of(v).pop();
                        _startGuardianFromAlert(push);
                      },
                    ),
                  ],
                ],
              ),
    );
  }

  /// "Start Silent Guardian" on a sound alert: on the robot that heard it
  /// (when it is one of this account's), for the alert's dog.
  Future<void> _startGuardianFromAlert(ForegroundPush push) async {
    final device = push.deviceId;
    if (device != null &&
        device != ref.read(deviceIdProvider) &&
        ref.read(pairedDevicesProvider).devices.any((d) => d.deviceId == device)) {
      connTrace('alert-start-sg', 'switching robot → $device');
      await ref.read(deviceIdProvider.notifier).setDeviceId(device);
      if (!mounted) return;
    }
    connTrace('alert-start-sg', 'device=$device dog=${push.dogId}');
    final navCtx = _rootNavigatorKey.currentContext;
    final messenger = navCtx == null ? null : ScaffoldMessenger.maybeOf(navCtx);
    await ref.read(modeStateProvider.notifier).setMode(
          RobotMode.silentGuardian,
          reason: 'sound_alert',
          dogId: push.dogId,
        );
    if (!mounted) return;
    final mode = ref.read(modeStateProvider);
    final l = ref.read(l10nProvider);
    messenger?.showSnackBar(SnackBar(
      content: Text(mode.isChanging || mode.currentMode == RobotMode.silentGuardian
          ? l.alertStartingSilentGuardian
          : (mode.error ?? l.errNotConnectedToRobot)),
    ));
  }

  @override
  void dispose() {
    _backgroundTeardownTimer?.cancel();
    _authSub?.close();
    _localModeSub?.close();
    _demoModeSub?.close();
    _pushTargetSub?.close();
    _authRefresh.dispose();
    DioClient.onUnauthorized = null;
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    switch (state) {
      case AppLifecycleState.paused:
      case AppLifecycleState.inactive:
        // Build 113: stop the wheels the instant we lose foreground while
        // driving. The robot's 500ms motor watchdog is the backstop; this
        // makes the stop immediate (sends a zero over whatever transport is
        // alive, and zeros local state so resume can't pick up at speed).
        // Not while the robot is asleep with nothing moving: there is
        // nothing to stop, and an unprompted command is exactly what a
        // sleeping robot should not get.
        if (!ref.read(robotAsleepProvider) ||
            ref.read(motorControlProvider).isMoving) {
          ref.read(motorControlProvider.notifier).emergencyStop();
        }

        final bgAudio = ref.read(settingsProvider).backgroundAudioEnabled;
        if (bgAudio) {
          print('App: Lifecycle → $state — pausing video only (background audio ON)');
          ref.read(webrtcProvider.notifier).pauseVideoOnly();
        } else {
          print('App: Lifecycle → $state — pausing WebRTC');
          ref.read(webrtcProvider.notifier).pause();
        }
        // B4: schedule a deterministic teardown if we stay backgrounded long
        // enough that iOS will suspend us. Avoids the "video is broken until
        // sign out and back in" failure mode after a long background.
        _backgroundTeardownTimer?.cancel();
        _backgroundTeardownTimer = Timer(_backgroundTeardownDelay, () {
          print('App: Background teardown timer fired — forcing hard teardown');
          ref.read(webrtcProvider.notifier).hardTeardown();
        });
        break;
      case AppLifecycleState.resumed:
        print('App: Lifecycle → resumed — resuming WebRTC');
        _backgroundTeardownTimer?.cancel();
        // B4: if WS is dead by the time we foreground (iOS suspended us, or
        // the relay heartbeat-timed-out at 4002), tear down WebRTC hard so
        // the next reconnect builds a fresh PeerConnection rather than
        // layering an offer onto stale ICE state.
        final ws = ref.read(websocketClientProvider);
        if (ws.state != WsConnectionState.connected) {
          print('App: WS not connected on resume — hard teardown before reconnect');
          ref.read(webrtcProvider.notifier).hardTeardown();
        } else {
          ref.read(webrtcProvider.notifier).resume();
        }
        ref.read(connectionProvider.notifier).onAppResumed();
        break;
      case AppLifecycleState.detached:
        // Build 89: don't send client_closing — that frame is part of the
        // disabled session_hello protocol and the relay logs a warning on
        // unknown frames. Just hard-teardown WebRTC and close the WS.
        // Build 134: shutdown() (not hardTeardown) — also disposes the
        // renderer so its native texture callback can't fire into the
        // dying engine (iOS termination crash, build 133).
        print('App: Lifecycle → detached — disconnecting');
        try {
          ref.read(webrtcProvider.notifier).shutdown();
        } catch (_) {/* best-effort */}
        try {
          ref.read(websocketClientProvider).disconnect();
        } catch (_) {/* best-effort */}
        break;
      default:
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    // Brand re-theme: night mode no longer shifts the chrome colour (signal
    // blue is status-only, never a brand colour); the mode badge still shows
    // the word. Light = "White / Black / Gold", dark = "Stealth Black",
    // following the device setting (the app has no theme setting of its own).
    // Settings → Language. null = follow the device locale.
    final locale = ref.watch(localeProvider);
    return MaterialApp.router(
      title: 'WIM-Z',
      theme: WimzTheme.light,
      darkTheme: WimzTheme.dark,
      themeMode: ThemeMode.system,
      routerConfig: _router,
      debugShowCheckedModeBanner: false,
      locale: locale,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      // Build 179: cap the system text scale. Many controls (mode bar,
      // quick actions, HUD) have fixed heights sized for 1.0; a large-font
      // or display-zoomed phone pushed labels past them and they overlapped.
      // 1.0–kMaxTextScale keeps accessibility headroom without the overflow.
      builder: (context, child) {
        final mq = MediaQuery.of(context);
        return MediaQuery(
          data: mq.copyWith(
            textScaler: mq.textScaler.clamp(
              minScaleFactor: 1.0,
              maxScaleFactor: kMaxTextScale,
            ),
          ),
          // Foreground pushes banner over every route (demo view included).
          child: PushBannerHost(
            onOpen: _openPushMedia,
            child: child ?? const SizedBox.shrink(),
          ),
        );
      },
    );
  }
}

/// Upper bound for the system text scale applied app-wide (see the
/// MaterialApp builder). Fixed-height controls are laid out for 1.0; 1.2
/// still honours "larger text" settings without labels overlapping.
const double kMaxTextScale = 1.2;
