import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../domain/providers/frame_feed_provider.dart';
import '../../../l10n/l10n.dart';
import '../../theme/app_theme.dart';

/// "Help WIM-Z learn" (Frame Feed v1, APP2): the robot's `frame_feed_enabled`
/// switch. Draws nothing unless the status says `frame_feed_available`.
/// The switch shows what the last status (or the last reply) said; nothing
/// is stored on the phone.
class FrameFeedSettingsRow extends ConsumerStatefulWidget {
  const FrameFeedSettingsRow({super.key});

  @override
  ConsumerState<FrameFeedSettingsRow> createState() =>
      _FrameFeedSettingsRowState();
}

class _FrameFeedSettingsRowState extends ConsumerState<FrameFeedSettingsRow> {
  @override
  void initState() {
    super.initState();
    // Fresh counters when Settings opens.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) ref.read(frameFeedStatusRefreshProvider)();
    });
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final status = ref.watch(frameFeedStatusProvider);
    if (!status.available) return const SizedBox.shrink();

    ref.listen<FrameFeedSwitchState>(frameFeedSwitchProvider, (prev, next) {
      if (next.failure == null || identical(prev, next) || next.busy) return;
      final messenger = ScaffoldMessenger.maybeOf(context);
      messenger?.hideCurrentSnackBar();
      messenger?.showSnackBar(SnackBar(
        content: Text(
            next.robotUnreachable ? l.frameFeedOffline : l.unknownError),
      ));
    });

    final sw = ref.watch(frameFeedSwitchProvider);
    final on = sw.replied ?? status.enabled;
    final muted = TextStyle(color: context.wimz.inkMuted, fontSize: 12);

    return SwitchListTile(
      secondary: sw.busy
          ? const SizedBox(
              width: 24,
              height: 24,
              child: CircularProgressIndicator(strokeWidth: 2),
            )
          : Icon(
              Icons.school_outlined,
              color: on
                  ? Theme.of(context).colorScheme.primary
                  : context.wimz.inkMuted,
            ),
      title: Text(l.frameFeedTitle),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(l.frameFeedSubtitle, style: muted),
          if (on)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(
                l.frameFeedCounts(status.savedToday, status.sentToday),
                style: muted,
              ),
            ),
        ],
      ),
      value: on,
      onChanged: sw.busy
          ? null
          : (v) => ref.read(frameFeedSwitchProvider.notifier).setEnabled(v),
    );
  }
}
