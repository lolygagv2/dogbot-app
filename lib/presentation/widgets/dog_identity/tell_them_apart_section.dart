import 'dart:async';
import 'dart:io';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';

import '../../../core/utils/conn_trace.dart';
import '../../../core/utils/reference_photo.dart';
import '../../../data/datasources/sounds_api.dart';
import '../../../data/models/dog_identity.dart';
import '../../../data/models/notification_event.dart'
    show absolutizeAttachmentUrl;
import '../../../data/models/sound_catalog.dart';
import '../../../domain/providers/auth_provider.dart';
import '../../../domain/providers/dog_identity_provider.dart';
import '../../../l10n/l10n.dart';
import '../../theme/app_theme.dart';

/// Name call limits (shared contract 1.0, C13).
const Duration kNameCallMin = Duration(milliseconds: 300); // NAME_CALL_MIN_S
const Duration kNameCallMax = Duration(seconds: 3); // NAME_CALL_MAX_S

/// A reference photo's URL for a grid tile: the relay's optional
/// `?edge=<px>` returns a smaller copy (relay brief 2026-12-01 §1).
String? referenceThumbUrl(String? raw, {int edge = 384}) {
  final url = absolutizeAttachmentUrl(raw);
  if (url == null) return null;
  final uri = Uri.tryParse(url);
  if (uri == null) return url;
  return uri.replace(
      queryParameters: {...uri.queryParameters, 'edge': '$edge'}).toString();
}

/// The custom-sound slot that holds a dog's name call (contract C9).
String nameCallSlotId(String dogId) => 'name_call_$dogId';

/// Dog Identity v1, APP3 (contract C6, C9, C15 rows 1-5): the "Tell them
/// apart" section of the dog profile — notes, reference photos, name call.
///
/// The caller shows it only while `dogIdentityEnabled` is true. The notes
/// field edits [marksController]; the screen's own Save sends it (C15 row
/// 2) together with the other profile fields.
class TellThemApartSection extends ConsumerStatefulWidget {
  final String dogId;
  final String dogName;
  final TextEditingController marksController;

  const TellThemApartSection({
    super.key,
    required this.dogId,
    required this.dogName,
    required this.marksController,
  });

  @override
  ConsumerState<TellThemApartSection> createState() =>
      _TellThemApartSectionState();
}

class _TellThemApartSectionState extends ConsumerState<TellThemApartSection> {
  bool _marksHydrated = false;
  bool _busy = false;

  void _hydrateMarks(DogIdentity? id) {
    if (_marksHydrated || id == null) return;
    _marksHydrated = true;
    if (widget.marksController.text.isEmpty) {
      widget.marksController.text = id.marksOwner;
    }
  }

  void _fail() {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(context.l10n.identityFailed)));
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
    } on IdentityRefusal catch (e) {
      if (!mounted) return;
      if (e.reason == 'reference_limit') {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text(context.l10n.identityRefLimit(widget.dogName))));
      } else {
        _fail();
      }
    } catch (e) {
      connTrace('identity', 'section action failed: $e');
      _fail();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _addPhoto() async {
    final l = context.l10n;
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.camera_alt),
              title: Text(l.identityTakePhoto),
              onTap: () => Navigator.pop(ctx, ImageSource.camera),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library),
              title: Text(l.identityChooseLibrary),
              onTap: () => Navigator.pop(ctx, ImageSource.gallery),
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
    if (source == null) return;
    final picked = await ImagePicker().pickImage(source: source);
    if (picked == null) return;
    await _run(() async {
      final jpeg = await prepareReferenceJpeg(picked.path);
      if (jpeg == null) throw const IdentityRefusal(null, 'undecodable image');
      await ref
          .read(dogIdentityProvider(widget.dogId).notifier)
          .addReference(jpeg);
    });
  }

  Future<void> _confirm(DogReference r) => _run(() => ref
      .read(dogIdentityProvider(widget.dogId).notifier)
      .confirmReference(r.refId));

  Future<void> _remove(DogReference r, {required bool ask}) async {
    if (ask) {
      final l = context.l10n;
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          content: Text(l.identityRemoveConfirm),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: Text(l.identityKeep),
            ),
            TextButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text(l.identityRemove),
            ),
          ],
        ),
      );
      if (ok != true) return;
    }
    await _run(() => ref
        .read(dogIdentityProvider(widget.dogId).notifier)
        .removeReference(r.refId));
  }

  @override
  Widget build(BuildContext context) {
    final provider = dogIdentityProvider(widget.dogId);
    ref.listen<DogIdentityState>(
        provider, (_, next) => _hydrateMarks(next.identity));
    final state = ref.watch(provider);
    final identity = state.identity;
    _hydrateMarks(identity);
    final l = context.l10n;
    final w = context.wimz;
    final cs = Theme.of(context).colorScheme;
    final label = TextStyle(
        color: cs.onSurface, fontSize: 14, fontWeight: FontWeight.w600);
    final helper = TextStyle(color: w.inkMuted, fontSize: 12);

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: w.surfaceRaised,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: w.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  l.identitySectionTitle,
                  style: TextStyle(
                    color: cs.onSurface,
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              if (state.loading || _busy)
                const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              else if (state.loadFailed)
                IconButton(
                  visualDensity: VisualDensity.compact,
                  padding: EdgeInsets.zero,
                  icon: const Icon(Icons.refresh, size: 18),
                  onPressed: () => ref.read(provider.notifier).load(),
                ),
            ],
          ),
          const SizedBox(height: 16),

          // Part 1: notes
          Text(l.identityMarksLabel(widget.dogName), style: label),
          const SizedBox(height: 8),
          TextField(
            key: const ValueKey('identity_marks_field'),
            controller: widget.marksController,
            enabled: identity != null,
            maxLength: DogIdentity.marksMaxChars,
            minLines: 3,
            maxLines: 6,
            textCapitalization: TextCapitalization.sentences,
            decoration: InputDecoration(
              hintText: l.identityMarksPlaceholder,
              hintMaxLines: 3,
              border: const OutlineInputBorder(),
            ),
          ),
          if (identity != null && identity.marksAssistant.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(l.identityMarksAssistantLabel, style: label),
            const SizedBox(height: 4),
            Text(identity.marksAssistant,
                style: TextStyle(color: w.inkMuted, fontSize: 13)),
          ],
          const SizedBox(height: 20),

          // Part 2: reference photos
          Text(l.identityRefsLabel, style: label),
          const SizedBox(height: 4),
          Text(l.identityRefsHelper(widget.dogName), style: helper),
          const SizedBox(height: 12),
          if (identity != null)
            LayoutBuilder(
              builder: (context, c) {
                const gap = 8.0;
                final tile = (c.maxWidth - 2 * gap) / 3;
                return Wrap(
                  spacing: gap,
                  runSpacing: 12,
                  children: [
                    for (final r in identity.references)
                      _ReferenceTile(
                        reference: r,
                        size: tile,
                        onConfirm: _busy ? null : () => _confirm(r),
                        onRemove: _busy
                            ? null
                            : () => _remove(r, ask: r.ownerConfirmed),
                      ),
                    if (identity.references.length < DogIdentity.referenceMax)
                      InkWell(
                        key: const ValueKey('identity_add_photo'),
                        onTap: _busy ? null : _addPhoto,
                        borderRadius: BorderRadius.circular(10),
                        child: Container(
                          width: tile,
                          height: tile,
                          decoration: BoxDecoration(
                            color: w.surfaceSunken,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: w.line),
                          ),
                          child: Icon(Icons.add_a_photo_outlined,
                              color: w.inkMuted),
                        ),
                      ),
                  ],
                );
              },
            ),
          const SizedBox(height: 20),

          // Part 3: name call
          Text(l.identityNameCallLabel, style: label),
          const SizedBox(height: 4),
          Text(l.identityNameCallHelper(widget.dogName), style: helper),
          const SizedBox(height: 12),
          if (identity != null)
            NameCallRecorder(
              dogId: widget.dogId,
              recorded: identity.nameCallRecorded,
              onSaved: () => ref.read(provider.notifier).load(),
            ),
        ],
      ),
    );
  }
}

class _ReferenceTile extends StatelessWidget {
  final DogReference reference;
  final double size;
  final VoidCallback? onConfirm;
  final VoidCallback? onRemove;

  const _ReferenceTile({
    required this.reference,
    required this.size,
    required this.onConfirm,
    required this.onRemove,
  });

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final w = context.wimz;
    final url = referenceThumbUrl(reference.url);
    final compact = TextButton.styleFrom(
      padding: const EdgeInsets.symmetric(horizontal: 6),
      minimumSize: const Size(0, 32),
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      textStyle: const TextStyle(fontSize: 12),
    );
    return SizedBox(
      width: size,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(10),
            child: Stack(
              children: [
                Container(
                  width: size,
                  height: size,
                  color: w.surfaceSunken,
                  child: url == null
                      ? Icon(Icons.pets, color: w.inkMuted)
                      : Image.network(
                          url,
                          fit: BoxFit.cover,
                          cacheWidth: 384,
                          gaplessPlayback: true,
                          errorBuilder: (_, __, ___) => Icon(
                              Icons.broken_image_outlined,
                              color: w.inkMuted),
                        ),
                ),
                if (!reference.ownerConfirmed)
                  Positioned(
                    left: 0,
                    right: 0,
                    bottom: 0,
                    child: Container(
                      color: w.scrim(0.7),
                      padding: const EdgeInsets.symmetric(
                          horizontal: 4, vertical: 2),
                      child: Text(
                        l.identityFromAi,
                        textAlign: TextAlign.center,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: w.onVideo,
                          fontSize: 10,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
          if (!reference.ownerConfirmed)
            TextButton(
              style: compact,
              onPressed: onConfirm,
              child: Text(l.identityConfirm),
            ),
          TextButton(
            style: compact,
            onPressed: onRemove,
            child: Text(l.identityRemove),
          ),
        ],
      ),
    );
  }
}

/// Hold-to-record name call (contract C9): the owner's real voice, 0.3 s to
/// 3.0 s, saved through the existing custom sound replace flow to the slot
/// `name_call_<dog_id>` as WAV (a format that flow already accepts).
class NameCallRecorder extends ConsumerStatefulWidget {
  final String dogId;
  final bool recorded;

  /// Called after a successful Save (the caller reloads the identity).
  final VoidCallback onSaved;

  const NameCallRecorder({
    super.key,
    required this.dogId,
    required this.recorded,
    required this.onSaved,
  });

  @override
  ConsumerState<NameCallRecorder> createState() => _NameCallRecorderState();
}

class _NameCallRecorderState extends ConsumerState<NameCallRecorder> {
  AudioRecorder? _recorder;
  AudioPlayer? _player;
  final Stopwatch _held = Stopwatch();
  Timer? _maxTimer;
  bool _starting = false;
  bool _recording = false;
  bool _releaseWhileStarting = false;
  bool _saving = false;
  String? _path; // a kept recording, ready to Play / Save

  @override
  void dispose() {
    _maxTimer?.cancel();
    _recorder?.dispose();
    _player?.dispose();
    super.dispose();
  }

  void _say(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));
  }

  Future<void> _start() async {
    if (_starting || _recording || _saving) return;
    _starting = true;
    _releaseWhileStarting = false;
    final l = context.l10n;
    try {
      await _player?.stop();
      _recorder ??= AudioRecorder();
      if (!await _recorder!.hasPermission()) {
        _say(l.identityMicDenied);
        return;
      }
      final dir = await getTemporaryDirectory();
      final path = '${dir.path}/${nameCallSlotId(widget.dogId)}_'
          '${DateTime.now().millisecondsSinceEpoch}.wav';
      await _recorder!.start(
        const RecordConfig(
          encoder: AudioEncoder.wav,
          sampleRate: 44100,
          numChannels: 1,
        ),
        path: path,
      );
      _held
        ..reset()
        ..start();
      _maxTimer = Timer(kNameCallMax, _stop);
      if (mounted) setState(() => _recording = true);
      if (_releaseWhileStarting) await _stop();
    } catch (e) {
      connTrace('name-call', 'record start failed: $e');
      _say(l.identityFailed);
    } finally {
      _starting = false;
    }
  }

  Future<void> _stop() async {
    if (_starting && !_recording) {
      _releaseWhileStarting = true;
      return;
    }
    if (!_recording) return;
    _recording = false;
    _maxTimer?.cancel();
    _held.stop();
    final length = _held.elapsed;
    String? path;
    try {
      path = await _recorder?.stop();
    } catch (e) {
      connTrace('name-call', 'record stop failed: $e');
    }
    if (!mounted) return;
    if (path == null) {
      setState(() {});
      _say(context.l10n.identityFailed);
      return;
    }
    if (length < kNameCallMin) {
      try {
        await File(path).delete();
      } catch (_) {
        // a stray temp file is harmless
      }
      if (!mounted) return;
      setState(() {});
      _say(context.l10n.identityHoldLonger);
      return;
    }
    connTrace('name-call', 'recorded ${length.inMilliseconds}ms');
    setState(() => _path = path);
  }

  Future<void> _play() async {
    final path = _path;
    if (path == null) return;
    final l = context.l10n;
    try {
      _player ??= AudioPlayer();
      await _player!.stop();
      await _player!.play(DeviceFileSource(path));
    } catch (e) {
      connTrace('name-call', 'play failed: $e');
      _say(l.identityFailed);
    }
  }

  Future<void> _save() async {
    final path = _path;
    final token = ref.read(authTokenProvider);
    if (path == null || token == null || _saving) return;
    setState(() => _saving = true);
    final l = context.l10n;
    final slot = nameCallSlotId(widget.dogId);
    final err = await ref.read(soundsApiProvider).replace(
          token: token,
          dogId: widget.dogId,
          slot: SoundSlot(id: slot, group: SoundGroup.cue),
          filePath: path,
          filename: '$slot.wav',
          // Relay brief 2026-12-01 §3: ?kind=sound&label=Name%20call
          label: 'Name call',
        );
    connTrace('name-call', 'save slot=$slot → ${err ?? 'ok'}');
    if (!mounted) return;
    if (err != null) {
      setState(() => _saving = false);
      _say(l.identityFailed);
      return;
    }
    setState(() {
      _saving = false;
      _path = null;
    });
    widget.onSaved();
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final w = context.wimz;
    final cs = Theme.of(context).colorScheme;
    final holdLabel =
        widget.recorded ? l.identityHoldToRecordAgain : l.identityHoldToRecord;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.recorded) ...[
          Row(
            children: [
              Icon(Icons.check_circle_outline, size: 16, color: cs.onSurface),
              const SizedBox(width: 6),
              Text(l.identityRecorded,
                  style: TextStyle(color: cs.onSurface, fontSize: 13)),
            ],
          ),
          const SizedBox(height: 8),
        ],
        Listener(
          onPointerDown: (_) => _start(),
          onPointerUp: (_) => _stop(),
          onPointerCancel: (_) => _stop(),
          child: Container(
            key: const ValueKey('identity_hold_to_record'),
            padding: const EdgeInsets.symmetric(vertical: 14),
            decoration: BoxDecoration(
              color: _recording ? cs.error : w.surfaceSunken,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: _recording ? cs.error : w.line),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(_recording ? Icons.mic : Icons.mic_none,
                    size: 20, color: _recording ? cs.onError : cs.onSurface),
                const SizedBox(width: 8),
                Text(
                  holdLabel,
                  style: TextStyle(
                    color: _recording ? cs.onError : cs.onSurface,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
        ),
        if (_path != null) ...[
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _saving ? null : _play,
                  icon: const Icon(Icons.play_arrow),
                  label: Text(l.identityPlay),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: FilledButton(
                  onPressed: _saving ? null : _save,
                  child: _saving
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : Text(l.save),
                ),
              ),
            ],
          ),
        ],
      ],
    );
  }
}
