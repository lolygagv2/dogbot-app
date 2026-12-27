import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../data/datasources/frame_feed_api.dart';
import '../../../data/models/frame_feed.dart';
import '../../../domain/providers/auth_provider.dart';
import '../../../domain/providers/frame_feed_provider.dart';
import '../../../l10n/l10n.dart';
import '../../theme/app_theme.dart';

/// Opens "Record a trick" (Frame Feed v1, APP3) over the current screen.
/// A modal sheet: the live video behind it keeps running.
Future<void> showRecordTrickSheet(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (_) => const RecordTrickSheet(),
  );
}

/// The owner types a trick name and the robot records a 6 s burst under it
/// (F8 row 2, `tag_burst`). No labels and no pictures are shown.
class RecordTrickSheet extends ConsumerStatefulWidget {
  const RecordTrickSheet({super.key});

  @override
  ConsumerState<RecordTrickSheet> createState() => _RecordTrickSheetState();
}

class _RecordTrickSheetState extends ConsumerState<RecordTrickSheet> {
  final _name = TextEditingController();
  Timer? _tick;
  bool _recording = false;
  int _secondsLeft = kFrameFeedTagBurstSeconds;
  String? _message;

  @override
  void initState() {
    super.initState();
    _name.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _tick?.cancel();
    _name.dispose();
    super.dispose();
  }

  Future<void> _record() async {
    final l = context.l10n;
    final name = _name.text.trim();
    final token = ref.read(authTokenProvider);
    if (name.isEmpty || _recording || token == null) return;

    setState(() {
      _recording = true;
      _message = null;
      _secondsLeft = kFrameFeedTagBurstSeconds;
    });
    _tick?.cancel();
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      if (_secondsLeft > 0) setState(() => _secondsLeft--);
    });

    String message;
    try {
      final r = await ref.read(frameFeedApiProvider).tagBurst(token, name,
          deviceId: ref.read(frameFeedDeviceIdProvider)());
      if (r.framesSaved >= 1) {
        message = l.recordTrickSaved(r.framesSaved, name);
        await ref.read(recentTricksProvider.notifier).add(name);
      } else {
        message = l.recordTrickNoDog;
      }
    } on FrameFeedRefusal catch (e) {
      if (e.reason == FrameFeedReason.rateLimited) {
        message = l.recordTrickRateLimited;
      } else if (e.reason == FrameFeedReason.invalidTagText) {
        message = l.recordTrickInvalid;
      } else if (e.robotUnreachable) {
        message = l.frameFeedOffline;
      } else {
        // feature_disabled (switched off meanwhile) or a transport failure.
        message = l.unknownError;
        ref.read(frameFeedStatusRefreshProvider)();
      }
    }
    _tick?.cancel();
    if (!mounted) return;
    setState(() {
      _recording = false;
      _message = message;
    });
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final w = context.wimz;
    final recent = ref.watch(recentTricksProvider);
    final canRecord = !_recording && _name.text.trim().isNotEmpty;

    return SafeArea(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(
            20, 0, 20, 20 + MediaQuery.of(context).viewInsets.bottom),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(l.recordTrickTitle,
                style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 16),
            TextField(
              controller: _name,
              enabled: !_recording,
              maxLength: kFrameFeedTagTextMaxChars,
              textInputAction: TextInputAction.done,
              textCapitalization: TextCapitalization.none,
              decoration: InputDecoration(
                labelText: l.recordTrickFieldLabel,
                hintText: l.recordTrickFieldHint,
                border: const OutlineInputBorder(),
              ),
            ),
            if (recent.isNotEmpty)
              Wrap(
                spacing: 8,
                runSpacing: 4,
                children: [
                  for (final t in recent.take(RecentTricksNotifier.keep))
                    ActionChip(
                      label: Text(t),
                      onPressed: _recording
                          ? null
                          : () {
                              _name.text = t;
                              _name.selection =
                                  TextSelection.collapsed(offset: t.length);
                            },
                    ),
                ],
              ),
            const SizedBox(height: 16),
            if (_recording)
              Row(
                children: [
                  Expanded(
                    child: Text(l.recordTrickRecording,
                        style: TextStyle(color: w.ink, fontSize: 15)),
                  ),
                  const SizedBox(width: 12),
                  Text(
                    '$_secondsLeft',
                    key: const ValueKey('record-trick-countdown'),
                    style: TextStyle(
                        color: w.ink,
                        fontSize: 28,
                        fontWeight: FontWeight.w700),
                  ),
                ],
              )
            else if (_message != null)
              Text(_message!, style: TextStyle(color: w.ink, fontSize: 15)),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: canRecord ? _record : null,
              child: Text(l.recordTrickRecord),
            ),
          ],
        ),
      ),
    );
  }
}
