import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../data/models/notification_event.dart';
import '../../../domain/providers/analytics_provider.dart';
import '../../../domain/providers/auth_provider.dart';
import '../../../domain/providers/dog_identity_provider.dart';
import '../../../domain/providers/dog_profiles_provider.dart';
import '../../../domain/providers/notifications_provider.dart';
import '../../../l10n/l10n.dart';
import '../../theme/app_theme.dart';
import '../../widgets/dog_identity/who_ate_it_sheet.dart';
import '../../widgets/notifications/attachment_thumb.dart';
import '../../widgets/notifications/draft_action_row.dart';
import 'activity_dashboard.dart';

/// Activity screen with Dashboard and Events tabs
class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  Set<NotificationEventType>? _activeFilter;

  @override
  void initState() {
    super.initState();
    final initialIndex = ref.read(activityTabIndexProvider);
    _tabController = TabController(length: 2, vsync: this, initialIndex: initialIndex);
    _tabController.addListener(() {
      if (!_tabController.indexIsChanging) {
        ref.read(activityTabIndexProvider.notifier).state = _tabController.index;
      }
    });
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final unreadCount = ref.watch(unreadCountProvider);
    final selectedDog = ref.watch(selectedDogProvider);
    final w = context.wimz;
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: Text(context.l10n.notificationsTitle),
        actions: [
          // Events tab actions only
          if (_tabController.index == 1 && unreadCount > 0)
            TextButton(
              onPressed: () {
                ref.read(notificationsProvider.notifier).markAllAsRead();
              },
              child: Text(context.l10n.notificationsMarkAllRead),
            ),
          if (_tabController.index == 1)
            PopupMenuButton<String>(
              icon: const Icon(Icons.filter_list),
              onSelected: (value) {
                if (value == 'clear_all') {
                  ref.read(notificationsProvider.notifier).clearAll();
                  return;
                }
                setState(() {
                  if (value == 'all') {
                    _activeFilter = null;
                  } else {
                    _activeFilter = _getFilterSet(value);
                  }
                });
              },
              itemBuilder: (context) => [
                PopupMenuItem(value: 'all', child: Text(context.l10n.notificationsFilterAll)),
                PopupMenuItem(value: 'behaviors', child: Text(context.l10n.notificationsFilterBehaviors)),
                PopupMenuItem(value: 'missions', child: Text(context.l10n.notificationsFilterMissions)),
                PopupMenuItem(value: 'alerts', child: Text(context.l10n.notificationsFilterAlerts)),
                PopupMenuItem(value: 'treats', child: Text(context.l10n.notificationsFilterTreats)),
                PopupMenuItem(value: 'coach', child: Text(context.l10n.notificationsFilterCoach)),
                const PopupMenuDivider(),
                PopupMenuItem(
                  value: 'clear_all',
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.delete_outline, size: 18, color: cs.error),
                      const SizedBox(width: 8),
                      Text(context.l10n.notificationsClearAll, style: TextStyle(color: cs.error)),
                    ],
                  ),
                ),
              ],
            ),
        ],
        bottom: TabBar(
          controller: _tabController,
          onTap: (_) => setState(() {}), // rebuild actions
          indicatorColor: cs.primary,
          labelColor: cs.primary,
          unselectedLabelColor: w.inkMuted,
          tabs: [
            Tab(icon: const Icon(Icons.bar_chart, size: 20), text: context.l10n.notificationsTabDashboard),
            Tab(icon: const Icon(Icons.notifications, size: 20), text: context.l10n.notificationsTabEvents),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          ActivityDashboard(dogId: selectedDog?.id),
          _EventsTab(
            activeFilter: _activeFilter,
          ),
        ],
      ),
    );
  }

  Set<NotificationEventType> _getFilterSet(String filter) {
    return switch (filter) {
      'behaviors' => {
          NotificationEventType.sit,
          NotificationEventType.lieDown,
          NotificationEventType.stand,
          NotificationEventType.bark,
          NotificationEventType.happy,
        },
      'missions' => {
          NotificationEventType.missionStarted,
          NotificationEventType.missionCompleted,
          NotificationEventType.missionFailed,
          NotificationEventType.missionDraft,
        },
      'alerts' => {
          NotificationEventType.lowBattery,
          NotificationEventType.alert,
          NotificationEventType.connected,
          NotificationEventType.disconnected,
        },
      'treats' => {
          NotificationEventType.treatDispensed,
        },
      'coach' => {
          NotificationEventType.coachReward,
        },
      _ => {},
    };
  }
}

/// Events tab — the original notifications list
class _EventsTab extends ConsumerWidget {
  final Set<NotificationEventType>? activeFilter;

  const _EventsTab({this.activeFilter});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final notifications = activeFilter != null
        ? ref.watch(filteredNotificationsProvider(activeFilter))
        : ref.watch(notificationsProvider);

    if (notifications.isEmpty) {
      return _buildEmptyState(context);
    }

    final grouped = _groupByDay(notifications);

    return RefreshIndicator(
      onRefresh: () => ref.read(notificationsProvider.notifier).refresh(),
      child: ListView.builder(
        padding: const EdgeInsets.only(bottom: 16),
        itemCount: grouped.length,
        itemBuilder: (context, index) {
          final entry = grouped.entries.elementAt(index);
          return _buildDaySection(context, ref, entry.key, entry.value);
        },
      ),
    );
  }

  Widget _buildEmptyState(BuildContext context) {
    final w = context.wimz;
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(
            Icons.notifications_none,
            size: 64,
            color: w.inkMuted,
          ),
          const SizedBox(height: 16),
          Text(
            context.l10n.notificationsEmpty,
            style: TextStyle(
              color: w.inkMuted,
              fontSize: 16,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            context.l10n.notificationsEmptyHint,
            style: TextStyle(
              color: w.inkMuted,
              fontSize: 14,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDaySection(
    BuildContext context,
    WidgetRef ref,
    _DayGroup group,
    List<NotificationEvent> events,
  ) {
    final w = context.wimz;
    final cs = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
          child: Text(
            group.label(context.l10n),
            style: TextStyle(
              color: w.inkMuted,
              fontSize: 12,
              fontWeight: FontWeight.w600,
              letterSpacing: 1,
            ),
          ),
        ),
        ...events.map((event) => Dismissible(
              key: ValueKey(event.id),
              direction: DismissDirection.endToStart,
              onDismissed: (_) {
                ref.read(notificationsProvider.notifier).removeNotification(event.id);
              },
              background: Container(
                alignment: Alignment.centerRight,
                padding: const EdgeInsets.only(right: 20),
                color: cs.error,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.delete, color: cs.onError),
                    const SizedBox(width: 6),
                    Text(context.l10n.delete,
                        style: TextStyle(color: cs.onError, fontWeight: FontWeight.w600)),
                  ],
                ),
              ),
              child: _NotificationTile(
                event: event,
                onTap: () {
                  ref.read(notificationsProvider.notifier).markAsRead(event.id);
                  // Dog Identity v1 (APP4): a treat row opens "Who ate it?".
                  // With the flag off the tap does only what it did before.
                  if (event.type == NotificationEventType.treatDispensed &&
                      ref.read(dogIdentityEnabledProvider)) {
                    showWhoAteItSheet(
                      context,
                      eventId: feedEventKey(event),
                      current: treatReviewOf(event),
                    );
                  }
                },
              ),
            )),
      ],
    );
  }

  Map<_DayGroup, List<NotificationEvent>> _groupByDay(
      List<NotificationEvent> notifications) {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final yesterday = today.subtract(const Duration(days: 1));
    final thisWeekStart = today.subtract(Duration(days: now.weekday - 1));

    final Map<_DayGroup, List<NotificationEvent>> grouped = {};

    for (final notification in notifications) {
      final date = DateTime(
        notification.timestamp.year,
        notification.timestamp.month,
        notification.timestamp.day,
      );

      _DayGroup label;
      if (date == today) {
        label = _DayGroup.today;
      } else if (date == yesterday) {
        label = _DayGroup.yesterday;
      } else if (date.isAfter(thisWeekStart)) {
        label = _DayGroup.thisWeek;
      } else {
        label = _DayGroup.earlier;
      }

      grouped.putIfAbsent(label, () => []);
      grouped[label]!.add(notification);
    }

    const sortOrder = _DayGroup.values;
    final sorted = Map.fromEntries(
      sortOrder
          .where((key) => grouped.containsKey(key))
          .map((key) => MapEntry(key, grouped[key]!)),
    );

    return sorted;
  }
}

/// Day buckets for the events list (declaration order = display order).
enum _DayGroup {
  today,
  yesterday,
  thisWeek,
  earlier;

  String label(AppLocalizations l) => switch (this) {
        _DayGroup.today => l.notificationsGroupToday,
        _DayGroup.yesterday => l.notificationsGroupYesterday,
        _DayGroup.thisWeek => l.notificationsGroupThisWeek,
        _DayGroup.earlier => l.notificationsGroupEarlier,
      };
}

/// Individual notification tile widget
class _NotificationTile extends ConsumerWidget {
  final NotificationEvent event;
  final VoidCallback? onTap;

  const _NotificationTile({
    required this.event,
    this.onTap,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final token = ref.watch(authProvider.select((a) => a.token));
    final w = context.wimz;
    final icon = _getIcon(event.type);
    final color = _getColor(context, event.type);
    // Dog Identity v1 (APP4): review line + camera icon on treat rows,
    // only while the relay reports dog_identity_enabled.
    final review = event.type == NotificationEventType.treatDispensed &&
            ref.watch(dogIdentityEnabledProvider)
        ? treatReviewOf(event)
        : null;
    final reviewLine = review == null
        ? null
        : treatReviewLine(context.l10n, review, (id) {
            final name = ref.watch(dogProfileProvider(id))?.name;
            if (name != null) return name;
            // The row's own dog name, when it is the dog being asked about.
            final own = event.metadata?['dog_name']?.toString();
            return id == event.dogId && own != null && own.isNotEmpty
                ? own
                : null;
          });

    return Material(
      color: event.isRead ? Colors.transparent : w.surfaceRaised,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Icon
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, color: color, size: 20),
              ),
              const SizedBox(width: 12),

              // Content
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            event.title,
                            style: TextStyle(
                              color: w.ink,
                              fontWeight:
                                  event.isRead ? FontWeight.normal : FontWeight.w600,
                              fontSize: 14,
                            ),
                          ),
                        ),
                        if (review != null && review.photoCount >= 1) ...[
                          Icon(Icons.photo_camera_outlined,
                              size: 14, color: w.inkMuted),
                          const SizedBox(width: 6),
                        ],
                        Text(
                          _formatTime(context, event.timestamp),
                          style: TextStyle(
                            color: w.inkMuted,
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                    if (event.subtitle != null) ...[
                      const SizedBox(height: 4),
                      Text(
                        event.subtitle!,
                        style: TextStyle(
                          color: w.inkMuted,
                          fontSize: 13,
                        ),
                      ),
                    ],
                    if (reviewLine != null) ...[
                      const SizedBox(height: 4),
                      Text(
                        reviewLine,
                        style: TextStyle(color: w.ink, fontSize: 13),
                      ),
                    ],
                    // Mission approval: Approve / Decline inline
                    if (event.type == NotificationEventType.missionDraft &&
                        event.metadata?['draft_id'] != null)
                      DraftActionRow(
                          draftId: event.metadata!['draft_id'].toString()),
                  ],
                ),
              ),

              // Still / clip attached by the robot or relay
              if (event.imageUrl != null || event.clipUrl != null) ...[
                const SizedBox(width: 8),
                AttachmentThumb(
                  imageUrl: event.imageUrl,
                  clipUrl: event.clipUrl,
                  authedImageUrl: token == null
                      ? null
                      : event.metadata?[kFeedPhotoUrlKey]?.toString(),
                  imageHeaders: token == null
                      ? null
                      : {'Authorization': 'Bearer $token'},
                ),
              ],

              // Unread indicator
              if (!event.isRead) ...[
                const SizedBox(width: 8),
                Container(
                  width: 8,
                  height: 8,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: Theme.of(context).colorScheme.primary,
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  IconData _getIcon(NotificationEventType type) {
    return switch (type) {
      NotificationEventType.bark => Icons.volume_up,
      NotificationEventType.sit => Icons.pets,
      NotificationEventType.lieDown => Icons.airline_seat_flat,
      NotificationEventType.stand => Icons.accessibility_new,
      NotificationEventType.treatDispensed => Icons.cookie,
      NotificationEventType.missionStarted => Icons.play_circle,
      NotificationEventType.missionCompleted => Icons.check_circle,
      NotificationEventType.missionFailed => Icons.cancel,
      NotificationEventType.lowBattery => Icons.battery_alert,
      NotificationEventType.alert => Icons.warning,
      NotificationEventType.happy => Icons.sentiment_very_satisfied,
      NotificationEventType.connected => Icons.wifi,
      NotificationEventType.disconnected => Icons.wifi_off,
      NotificationEventType.coachReward => Icons.school,
      NotificationEventType.panicAlert => Icons.crisis_alert,
      NotificationEventType.sgSummary => Icons.shield_outlined,
      NotificationEventType.missionDraft => Icons.fact_check_outlined,
      NotificationEventType.music => Icons.music_note,
    };
  }

  /// Every tile also shows the type icon and a title, so colour is never
  /// the only cue. Error slot = genuine alerts / failures only; "connected"
  /// is live status (signal); "disconnected" is a state, not an error.
  Color _getColor(BuildContext context, NotificationEventType type) {
    final w = context.wimz;
    final cs = Theme.of(context).colorScheme;
    return switch (type) {
      NotificationEventType.bark => cs.error,
      NotificationEventType.sit => w.ink,
      NotificationEventType.lieDown => w.ink,
      NotificationEventType.stand => w.inkMuted,
      NotificationEventType.treatDispensed => w.ink,
      NotificationEventType.missionStarted => cs.primary,
      NotificationEventType.missionCompleted => w.ink,
      NotificationEventType.missionFailed => cs.error,
      NotificationEventType.lowBattery => cs.error,
      NotificationEventType.alert => w.inkMuted,
      NotificationEventType.happy => w.ink,
      NotificationEventType.connected => w.signal,
      NotificationEventType.disconnected => w.inkMuted,
      NotificationEventType.coachReward => w.inkMuted,
      NotificationEventType.panicAlert => cs.error,
      NotificationEventType.sgSummary => w.ink,
      NotificationEventType.missionDraft => w.ink,
      NotificationEventType.music => w.inkMuted,
    };
  }

  String _formatTime(BuildContext context, DateTime timestamp) {
    // Defensive: any UTC-parsed instant renders in device-local time.
    // Locale-aware: "Sep 4, 3:04 PM" (en) / "9월 4일 오후 3:04" (ko).
    final locale = Localizations.localeOf(context).toString();
    return DateFormat.MMMd(locale).add_jm().format(timestamp.toLocal());
  }
}
