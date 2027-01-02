import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/websocket_client.dart';
import '../../../domain/providers/dog_profiles_provider.dart';
import '../../../l10n/l10n.dart';

/// Coach mode in the demo stays on the home screen, next to the picture, so
/// the tricks to ask for are shown here.
class DemoTrickBar extends ConsumerWidget {
  const DemoTrickBar({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final tricks = {
      'sit': l.quickActionsSit,
      'laydown': behaviorDisplayName(l, 'laydown'),
      'spin': behaviorDisplayName(l, 'spin'),
      'speak': behaviorDisplayName(l, 'speak'),
      'come': behaviorDisplayName(l, 'come'),
      'quiet': l.quickActionsQuiet,
      'good': l.quickActionsGood,
    };
    return SizedBox(
      height: 48,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        children: [
          for (final t in tricks.entries)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: ActionChip(
                label: Text(t.value),
                onPressed: () => ref
                    .read(websocketClientProvider)
                    .sendForceTrick(t.key,
                        dogId: ref.read(selectedDogProvider)?.id),
              ),
            ),
        ],
      ),
    );
  }
}
