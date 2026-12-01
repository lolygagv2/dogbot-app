import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

import '../../../data/models/dog_identity.dart';
import '../../../data/models/dog_profile.dart';
import '../../../domain/providers/dog_identity_provider.dart';
import '../../../domain/providers/dog_profiles_provider.dart';
import '../../../l10n/l10n.dart';
import '../../theme/app_theme.dart';
import '../../widgets/aruco_marker_view.dart';
import '../../widgets/dog_identity/tell_them_apart_section.dart';

/// Unified Edit Dog screen — replaces the bottom-sheet of one-off
/// rename/change-photo/change-breed dialogs. Single form, single Save.
/// Also exposes a Re-Print Marker action so users aren't forced to recreate
/// a dog just to reprint its ArUco tag (Build 104), and lets a marker be
/// assigned, changed or removed on an existing dog (saved with the form).
class EditDogScreen extends ConsumerStatefulWidget {
  final String dogId;

  const EditDogScreen({super.key, required this.dogId});

  @override
  ConsumerState<EditDogScreen> createState() => _EditDogScreenState();
}

class _EditDogScreenState extends ConsumerState<EditDogScreen> {
  late final TextEditingController _nameController;
  late final TextEditingController _breedController;
  late final TextEditingController _arucoController;

  /// Dog Identity v1: "What makes {dog} different" (marks_owner).
  late final TextEditingController _marksController;
  DogColor _color = DogColor.mixed;
  int _treatsPerReward = 1;
  bool _isSaving = false;
  bool _initialised = false;

  @override
  void initState() {
    super.initState();
    _nameController = TextEditingController();
    _breedController = TextEditingController();
    _arucoController = TextEditingController();
    _marksController = TextEditingController();
  }

  void _hydrateFrom(DogProfile profile) {
    _nameController.text = profile.name;
    _breedController.text = profile.breed ?? '';
    _arucoController.text = profile.arucoMarkerId?.toString() ?? '';
    _color = profile.color;
    _treatsPerReward = profile.treatsPerReward.clamp(1, 5);
    _initialised = true;
  }

  @override
  void dispose() {
    _nameController.dispose();
    _breedController.dispose();
    _arucoController.dispose();
    _marksController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final profile = ref.watch(dogProfileProvider(widget.dogId));
    final w = context.wimz;
    final cs = Theme.of(context).colorScheme;

    if (profile == null) {
      return Scaffold(
        appBar: AppBar(title: Text(context.l10n.editDogTitle)),
        body: Center(child: Text(context.l10n.editDogNotFound)),
      );
    }

    if (!_initialised) _hydrateFrom(profile);

    return Scaffold(
      appBar: AppBar(
        title: Text(context.l10n.editDogTitle),
        actions: [
          // The screen's ONE gold element: the Save action (gold as text).
          TextButton(
            style: TextButton.styleFrom(foregroundColor: w.goldDeep),
            onPressed: _isSaving ? null : () => _save(profile),
            child: _isSaving
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : Text(context.l10n.save),
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _PhotoEditor(profile: profile),
            const SizedBox(height: 24),
            TextField(
              controller: _nameController,
              textCapitalization: TextCapitalization.words,
              decoration: InputDecoration(
                labelText: context.l10n.dogNameLabel,
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _breedController,
              textCapitalization: TextCapitalization.words,
              decoration: InputDecoration(
                labelText: context.l10n.dogBreedLabel,
                hintText: context.l10n.editDogBreedHint,
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 16),
            DropdownButtonFormField<DogColor>(
              value: _color,
              decoration: InputDecoration(
                labelText: context.l10n.editDogCoatColorLabel,
                border: const OutlineInputBorder(),
              ),
              items: DogColor.values
                  .map((c) => DropdownMenuItem(
                        value: c,
                        child: Text(c.localizedLabel(context.l10n)),
                      ))
                  .toList(),
              onChanged: (v) {
                if (v != null) setState(() => _color = v);
              },
            ),
            const SizedBox(height: 24),
            _TreatsPerRewardStepper(
              value: _treatsPerReward,
              onChanged: (n) => setState(() => _treatsPerReward = n),
            ),
            const SizedBox(height: 24),
            _MarkerSection(
              profile: profile,
              controller: _arucoController,
              onChanged: () => setState(() {}),
              onAssignNext: () {
                final id = ref
                    .read(dogProfilesProvider.notifier)
                    .nextFreeArucoId();
                setState(() => _arucoController.text = id.toString());
              },
            ),
            // Dog Identity v1 (APP3): only while the relay reports
            // dog_identity_enabled. Off = this screen is exactly as before.
            if (ref.watch(dogIdentityEnabledProvider)) ...[
              const SizedBox(height: 24),
              TellThemApartSection(
                dogId: profile.id,
                dogName: _nameController.text.trim().isEmpty
                    ? profile.name
                    : _nameController.text.trim(),
                marksController: _marksController,
              ),
            ],
            const SizedBox(height: 24),
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                foregroundColor: cs.error,
                side: BorderSide(color: cs.error.withValues(alpha: 0.6)),
                padding: const EdgeInsets.symmetric(vertical: 14),
              ),
              onPressed: _isSaving ? null : () => _confirmDelete(profile),
              icon: const Icon(Icons.delete_forever),
              label: Text(context.l10n.editDogDeleteDog),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _save(DogProfile profile) async {
    final newName = _nameController.text.trim();
    if (newName.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.editDogNameEmpty)),
      );
      return;
    }

    // Marker: empty = none; otherwise 0–999 and not another dog's.
    final markerText = _arucoController.text.trim();
    final int? markerId = markerText.isEmpty ? null : int.tryParse(markerText);
    if (markerText.isNotEmpty &&
        (markerId == null || markerId < 0 || markerId > 999)) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.editDogMarkerInvalid)),
      );
      return;
    }
    if (markerId != null) {
      final owner = ref
          .read(dogProfilesProvider)
          .where((p) => p.id != profile.id && p.arucoMarkerId == markerId)
          .firstOrNull;
      if (owner != null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content:
                Text(context.l10n.editDogMarkerTaken(markerId, owner.name)),
          ),
        );
        return;
      }
    }

    setState(() => _isSaving = true);
    final messenger = ScaffoldMessenger.of(context);
    final router = GoRouter.of(context);
    final l = context.l10n;
    final cs = Theme.of(context).colorScheme;
    try {
      final newBreed = _breedController.text.trim();
      await ref.read(dogProfilesProvider.notifier).updateProfile(
            profile.copyWith(
              name: newName,
              breed: newBreed.isEmpty ? null : newBreed,
              color: _color,
              treatsPerReward: _treatsPerReward.clamp(1, 5),
              arucoMarkerId: markerId,
            ),
          );
      // Dog Identity v1 (C15 row 2): the notes save with the same Save.
      // Only when the section is on screen, loaded, and the text changed.
      if (ref.read(dogIdentityEnabledProvider)) {
        final loaded =
            ref.read(dogIdentityProvider(profile.id)).identity?.marksOwner;
        final marks = _marksController.text;
        if (loaded != null && marks != loaded) {
          try {
            await ref
                .read(dogIdentityProvider(profile.id).notifier)
                .saveMarks(marks);
          } on IdentityRefusal {
            messenger.showSnackBar(SnackBar(content: Text(l.identityFailed)));
            return;
          }
        }
      }
      messenger.showSnackBar(SnackBar(content: Text(l.editDogSaved)));
      if (mounted) router.pop();
    } catch (e) {
      messenger.showSnackBar(
        SnackBar(
          content: Row(
            children: [
              Icon(Icons.error_outline, size: 18, color: cs.onError),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  l.editDogSaveFailed('\$e'),
                  style: TextStyle(color: cs.onError),
                ),
              ),
            ],
          ),
          backgroundColor: cs.error,
        ),
      );
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  Future<void> _confirmDelete(DogProfile profile) async {
    final router = GoRouter.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final notifier = ref.read(dogProfilesProvider.notifier);
    final l = context.l10n;
    final cs = Theme.of(context).colorScheme;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l.editDogDeleteConfirmTitle),
        content: Text(l.editDogDeleteConfirmBody(profile.name)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(l.cancel),
          ),
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: cs.error,
              foregroundColor: cs.onError,
            ),
            onPressed: () => Navigator.pop(ctx, true),
            icon: const Icon(Icons.delete_forever, size: 18),
            label: Text(l.delete),
          ),
        ],
      ),
    );

    if (confirmed != true) return;
    await notifier.removeProfile(profile.id);
    messenger.showSnackBar(SnackBar(content: Text(l.editDogDeleted(profile.name))));
    if (mounted) router.go('/dogs');
  }
}

class _PhotoEditor extends ConsumerWidget {
  final DogProfile profile;
  const _PhotoEditor({required this.profile});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final w = context.wimz;
    final cs = Theme.of(context).colorScheme;
    return Center(
      child: Column(
        children: [
          GestureDetector(
            onTap: () => _changePhoto(context, ref),
            child: Container(
              width: 120,
              height: 120,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: w.surfaceRaised,
                border: Border.all(color: cs.primary, width: 3),
              ),
              child: _buildPhoto(context),
            ),
          ),
          const SizedBox(height: 8),
          TextButton.icon(
            onPressed: () => _changePhoto(context, ref),
            icon: const Icon(Icons.camera_alt, size: 18),
            label: Text(context.l10n.editDogChangePhoto),
          ),
        ],
      ),
    );
  }

  Widget _buildPhoto(BuildContext context) {
    if (profile.localPhotoPath != null) {
      final file = File(profile.localPhotoPath!);
      if (file.existsSync()) {
        return ClipOval(
          child: Image.file(
            file,
            fit: BoxFit.cover,
            width: 120,
            height: 120,
            key: ValueKey('edit_photo_${profile.id}_${profile.photoVersion}'),
          ),
        );
      }
    }
    if (profile.photoUrl != null) {
      return ClipOval(
        child: Image.network(profile.photoUrl!, fit: BoxFit.cover),
      );
    }
    return Icon(Icons.pets,
        color: Theme.of(context).colorScheme.primary, size: 48);
  }

  Future<void> _changePhoto(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    final notifier = ref.read(dogProfilesProvider.notifier);
    final l = context.l10n;
    final cs = Theme.of(context).colorScheme;

    final source = await showDialog<ImageSource>(
      context: context,
      builder: (ctx) => SimpleDialog(
        title: Text(l.editDogChoosePhotoSource),
        children: [
          SimpleDialogOption(
            onPressed: () => Navigator.pop(ctx, ImageSource.camera),
            child: ListTile(
              leading: const Icon(Icons.camera_alt),
              title: Text(l.dogPhotoTakePhoto),
            ),
          ),
          SimpleDialogOption(
            onPressed: () => Navigator.pop(ctx, ImageSource.gallery),
            child: ListTile(
              leading: const Icon(Icons.photo_library),
              title: Text(l.dogPhotoChooseFromGallery),
            ),
          ),
        ],
      ),
    );
    if (source == null) return;

    final image = await ImagePicker()
        .pickImage(source: source, maxWidth: 512, maxHeight: 512);
    if (image == null) return;

    try {
      final appDir = await getApplicationDocumentsDirectory();
      final photosDir = Directory('${appDir.path}/dog_photos');
      await photosDir.create(recursive: true);

      final permanentPath = '${photosDir.path}/${profile.id}.jpg';
      final oldFile = File(permanentPath);
      if (await oldFile.exists()) await oldFile.delete();
      await File(image.path).copy(permanentPath);

      PaintingBinding.instance.imageCache.clear();
      PaintingBinding.instance.imageCache.clearLiveImages();

      await notifier.updateProfilePhoto(profile.id, permanentPath);
      messenger.showSnackBar(SnackBar(content: Text(l.editDogPhotoUpdated)));
    } catch (e) {
      messenger.showSnackBar(
        SnackBar(
          content: Row(
            children: [
              Icon(Icons.error_outline, size: 18, color: cs.onError),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  l.editDogPhotoSaveFailed('\$e'),
                  style: TextStyle(color: cs.onError),
                ),
              ),
            ],
          ),
          backgroundColor: cs.error,
        ),
      );
    }
  }
}

class _TreatsPerRewardStepper extends StatelessWidget {
  final int value;
  final ValueChanged<int> onChanged;

  const _TreatsPerRewardStepper({
    required this.value,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    final w = context.wimz;
    final cs = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: w.surfaceRaised,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: w.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.cookie, color: cs.onSurface, size: 24),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  context.l10n.editDogTreatsPerReward,
                  style: TextStyle(
                    color: cs.onSurface,
                    fontSize: 16,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              IconButton(
                onPressed: value > 1 ? () => onChanged(value - 1) : null,
                icon: const Icon(Icons.remove_circle_outline),
                color: cs.primary,
              ),
              SizedBox(
                width: 32,
                child: Text(
                  '$value',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: cs.onSurface,
                    fontSize: 20,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              IconButton(
                onPressed: value < 5 ? () => onChanged(value + 1) : null,
                icon: const Icon(Icons.add_circle_outline),
                color: cs.primary,
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            _helperFor(context, value),
            style: TextStyle(
              color: w.inkMuted,
              fontSize: 12,
            ),
          ),
        ],
      ),
    );
  }

  String _helperFor(BuildContext context, int n) {
    switch (n) {
      case 1:
        return context.l10n.editDogTreatsHelper1;
      case 2:
        return context.l10n.editDogTreatsHelper2;
      case 3:
        return context.l10n.editDogTreatsHelper3;
      default:
        return context.l10n.editDogTreatsHelper4;
    }
  }
}

class _MarkerSection extends StatelessWidget {
  final DogProfile profile;
  final TextEditingController controller;
  final VoidCallback onChanged;
  final VoidCallback onAssignNext;
  const _MarkerSection({
    required this.profile,
    required this.controller,
    required this.onChanged,
    required this.onAssignNext,
  });

  @override
  Widget build(BuildContext context) {
    final text = controller.text.trim();
    final parsed = int.tryParse(text);
    final int? markerId =
        (parsed != null && parsed >= 0 && parsed <= 999) ? parsed : null;
    final unsaved = text != (profile.arucoMarkerId?.toString() ?? '');
    final w = context.wimz;
    final cs = Theme.of(context).colorScheme;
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
          Text(
            context.l10n.editDogArucoMarker,
            style: TextStyle(
              color: cs.onSurface,
              fontSize: 16,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            text.isEmpty
                ? context.l10n.editDogNoMarker
                : markerId == null
                    ? context.l10n.editDogMarkerInvalid
                    : context.l10n.editDogMarkerId(markerId),
            style: TextStyle(
              color: w.inkMuted,
              fontSize: 12,
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: controller,
            keyboardType: TextInputType.number,
            decoration: InputDecoration(
              labelText: context.l10n.addDogArucoIdLabel,
              hintText: context.l10n.addDogArucoIdHint,
              helperText:
                  text.isEmpty ? null : context.l10n.editDogMarkerClearHint,
              border: const OutlineInputBorder(),
              prefixIcon: const Icon(Icons.qr_code_2),
            ),
            onChanged: (_) => onChanged(), // refresh marker preview
          ),
          if (text.isEmpty) ...[
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: onAssignNext,
              icon: const Icon(Icons.add),
              label: Text(context.l10n.editDogAssignMarker),
            ),
          ],
          if (markerId != null) ...[
            const SizedBox(height: 12),
            Center(child: ArucoMarkerView(markerId: markerId, size: 160)),
            const SizedBox(height: 12),
            ElevatedButton.icon(
              onPressed: () => _printMarker(context, markerId, profile.name),
              icon: const Icon(Icons.print),
              label: Text(context.l10n.arucoPrintMarker),
            ),
          ],
          if (unsaved) ...[
            const SizedBox(height: 8),
            Row(
              children: [
                Icon(Icons.info_outline, size: 14, color: w.inkMuted),
                const SizedBox(width: 4),
                Expanded(
                  child: Text(
                    context.l10n.editDogMarkerUnsaved,
                    style: TextStyle(color: w.inkMuted, fontSize: 12),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  /// Build 104 — robust print flow. If the marker PNG bundle is present we
  /// print the marker directly; if not (the assets line is still commented
  /// out in pubspec), we fall back to a one-page PDF that prominently lists
  /// the marker ID + a URL the user can use to generate the actual marker
  /// from a public ArUco tool. Either way the user gets something printable.
  Future<void> _printMarker(
      BuildContext context, int markerId, String dogName) async {
    final messenger = ScaffoldMessenger.of(context);
    final l = context.l10n;
    final cs = Theme.of(context).colorScheme;
    final bytes = await loadArucoMarkerBytes(markerId);
    final pdf = pw.Document();
    final hasMarker = bytes != null;

    pdf.addPage(
      pw.Page(
        pageFormat: PdfPageFormat.letter,
        build: (ctx) => pw.Center(
          child: pw.Column(
            mainAxisAlignment: pw.MainAxisAlignment.center,
            children: [
              pw.Text(
                dogName.isNotEmpty ? dogName : 'Dog',
                style: pw.TextStyle(
                  fontSize: 32,
                  fontWeight: pw.FontWeight.bold,
                ),
              ),
              pw.SizedBox(height: 8),
              pw.Text(
                'ARUCO DICT_4X4_1000 — ID $markerId',
                style: const pw.TextStyle(fontSize: 14),
              ),
              pw.SizedBox(height: 24),
              if (hasMarker)
                pw.Container(
                  width: 4 * PdfPageFormat.inch,
                  height: 4 * PdfPageFormat.inch,
                  child: pw.Image(pw.MemoryImage(bytes),
                      fit: pw.BoxFit.contain),
                )
              else ...[
                pw.Container(
                  width: 4 * PdfPageFormat.inch,
                  height: 4 * PdfPageFormat.inch,
                  decoration: pw.BoxDecoration(
                    border: pw.Border.all(width: 2),
                  ),
                  alignment: pw.Alignment.center,
                  child: pw.Column(
                    mainAxisAlignment: pw.MainAxisAlignment.center,
                    children: [
                      pw.Text('ID $markerId',
                          style: pw.TextStyle(
                              fontSize: 96,
                              fontWeight: pw.FontWeight.bold)),
                      pw.SizedBox(height: 16),
                      pw.Text(
                        'Marker image not bundled in this build.',
                        style: const pw.TextStyle(fontSize: 12),
                      ),
                    ],
                  ),
                ),
                pw.SizedBox(height: 16),
                pw.Text(
                  'To generate this marker, visit:',
                  style: const pw.TextStyle(fontSize: 12),
                ),
                pw.Text(
                  'https://chev.me/arucogen/?dict=DICT_4X4_1000&id=$markerId',
                  style: pw.TextStyle(
                    fontSize: 12,
                    fontWeight: pw.FontWeight.bold,
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );

    try {
      await Printing.layoutPdf(
        onLayout: (PdfPageFormat format) async => pdf.save(),
        name: 'WIM-Z ArUco $markerId.pdf',
      );
    } catch (e) {
      messenger.showSnackBar(
        SnackBar(
          content: Row(
            children: [
              Icon(Icons.error_outline, size: 18, color: cs.onError),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  l.editDogPrintFailed('\$e'),
                  style: TextStyle(color: cs.onError),
                ),
              ),
            ],
          ),
          backgroundColor: cs.error,
        ),
      );
    }
  }
}
