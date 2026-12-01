import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/utils/conn_trace.dart';
import '../../../data/datasources/dog_identity_api.dart';
import '../../../data/models/dog_identity.dart';
import '../../../domain/providers/auth_provider.dart';
import '../../../domain/providers/dog_identity_provider.dart';
import '../../../domain/providers/dog_profiles_provider.dart';
import '../../../l10n/l10n.dart';
import '../../theme/app_theme.dart';

/// `h:mm a` in the phone's local time zone ("3:40 PM"). Other languages
/// get their own short time form.
String overrideTimeLabel(DateTime t, Locale locale) {
  final local = t.toLocal();
  return locale.languageCode == 'en'
      ? DateFormat('h:mm a', 'en').format(local)
      : DateFormat.jm(locale.toString()).format(local);
}

/// Dog Identity v1, APP2 (contract C3, C15 row 8): shows the temporary dog
/// override an assistant set, and lets the owner cancel it. The app never
/// creates one.
///
/// Drawn only while `dog_identity_enabled` is true, `override_dog_id` is
/// set and the PHONE's clock is before `override_expires_at`; the clock is
/// re-checked every 30 s so it disappears by itself without a new status.
class DogOverrideBanner extends ConsumerStatefulWidget {
  /// Test seam for the phone's clock.
  final DateTime Function() now;
  const DogOverrideBanner({super.key, this.now = DateTime.now});

  static const recheckEvery = Duration(seconds: 30);

  @override
  ConsumerState<DogOverrideBanner> createState() => _DogOverrideBannerState();
}

class _DogOverrideBannerState extends ConsumerState<DogOverrideBanner> {
  Timer? _tick;
  bool _cancelling = false;

  /// override_id the "robot is offline" line belongs to.
  String? _offlineFor;

  @override
  void initState() {
    super.initState();
    _tick = Timer.periodic(DogOverrideBanner.recheckEvery, (_) {
      if (!mounted) return;
      // Re-check the phone's clock, and ask the relay for the status again
      // (an override set by an assistant is not announced to the app).
      setState(() {});
      unawaited(ref.read(dogIdentityStatusProvider.notifier).refresh());
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  Future<void> _cancel(String? overrideId) async {
    final token = ref.read(authTokenProvider);
    if (token == null || _cancelling) return;
    setState(() {
      _cancelling = true;
      _offlineFor = null;
    });
    try {
      final cleared =
          await ref.read(dogIdentityApiProvider).clearOverride(token);
      connTrace('override', 'clear → cleared=$cleared');
      // Relay 2026-12-01: the clear goes to all of the owner's online
      // robots; cleared=false means no override was active on any of them.
      if (!cleared && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(context.l10n.overrideBannerNoneActive)),
        );
      }
      // Either answer: render from the next status. Ask for it now as well,
      // in case the frame is slow.
      unawaited(ref.read(dogIdentityStatusProvider.notifier).refresh());
    } on IdentityRefusal catch (e) {
      connTrace('override', 'clear → $e');
      if (!mounted) return;
      if (e.reason == 'robot_offline') {
        setState(() => _offlineFor = overrideId ?? '');
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(context.l10n.identityFailed)),
        );
      }
    } finally {
      if (mounted) setState(() => _cancelling = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!ref.watch(dogIdentityEnabledProvider)) return const SizedBox.shrink();
    final rs = ref.watch(dogIdentityStatusProvider);
    if (rs == null || !rs.hasLiveOverride(widget.now())) {
      return const SizedBox.shrink();
    }
    final l = context.l10n;
    final w = context.wimz;
    final cs = Theme.of(context).colorScheme;
    final dog = ref.watch(dogProfileProvider(rs.overrideDogId!));
    final time = overrideTimeLabel(
        rs.overrideExpiresAt!, Localizations.localeOf(context));
    final who = rs.overrideSetByName;
    final reason = rs.overrideReason;
    final showOffline = _offlineFor != null && _offlineFor == (rs.overrideId ?? '');

    return Container(
      margin: const EdgeInsets.fromLTRB(12, 8, 12, 0),
      padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
      decoration: WimzTheme.cardDecoration(context, radius: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Icon(Icons.swap_horiz, size: 18, color: cs.onSurface),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  l.overrideBannerLine1(dog?.name ?? rs.overrideDogId!, time),
                  style: TextStyle(
                    fontWeight: FontWeight.w600,
                    color: cs.onSurface,
                  ),
                ),
                if (who != null && reason != null)
                  Text(
                    l.overrideBannerLine2(who, reason),
                    style: TextStyle(fontSize: 12, color: w.inkMuted),
                  ),
                if (showOffline)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      l.overrideBannerOffline(time),
                      style: TextStyle(fontSize: 12, color: cs.error),
                    ),
                  ),
              ],
            ),
          ),
          _cancelling
              ? const Padding(
                  padding: EdgeInsets.symmetric(horizontal: 16),
                  child: SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                )
              : TextButton(
                  onPressed: () => _cancel(rs.overrideId),
                  child: Text(l.cancel),
                ),
        ],
      ),
    );
  }
}
