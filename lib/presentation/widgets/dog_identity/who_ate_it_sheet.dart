import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../data/datasources/dog_identity_api.dart';
import '../../../data/models/dog_identity.dart';
import '../../../data/models/notification_event.dart'
    show absolutizeAttachmentUrl;
import '../../../domain/providers/auth_provider.dart';
import '../../../domain/providers/dog_profiles_provider.dart';
import '../../../domain/providers/notifications_provider.dart';
import '../../../l10n/l10n.dart';
import '../../theme/app_theme.dart';

/// Dog Identity v1, APP4: the line under a treat row's existing text, chosen
/// by `eaten_outcome`. Null = no line (`cant_tell`, unknown or absent).
///
/// [nameOf] resolves a dog id to its name (null when the app does not know
/// the dog). A missing intended dog drops the "Meant for …" part.
String? treatReviewLine(
  AppLocalizations l,
  TreatReview review,
  String? Function(String dogId) nameOf,
) {
  final intendedId = review.intendedForDogId;
  final intended = intendedId == null ? null : nameOf(intendedId);
  String? line;
  switch (review.eatenOutcome) {
    case EatenOutcome.eaten:
      final eaterId = review.eatenByDogId;
      final eater = eaterId == null ? null : nameOf(eaterId);
      if (eater == null) return null;
      if (eaterId == intendedId) {
        line = l.treatAteIt(eater);
      } else if (intended != null) {
        line = l.treatMeantAteIt(intended, eater);
      } else {
        line = l.treatAteItOnly(eater);
      }
    case EatenOutcome.eatenUnknownDog:
      line = intended != null
          ? l.treatMeantUnknownDog(intended)
          : l.treatUnknownDog;
    case EatenOutcome.notEaten:
      line = intended != null ? l.treatMeantNotEaten(intended) : l.treatNotEaten;
    case EatenOutcome.cantTell:
    case null:
      return null;
  }
  return review.eatenSource == 'assistant' ? l.treatLineFromAi(line) : line;
}

/// One choice chip of the sheet and what it sends (APP4 mapping table).
class WhoAteItChoice {
  final EatenOutcome outcome;
  final String? eatenByDogId;
  const WhoAteItChoice(this.outcome, [this.eatenByDogId]);

  @override
  bool operator ==(Object other) =>
      other is WhoAteItChoice &&
      other.outcome == outcome &&
      other.eatenByDogId == eatenByDogId;

  @override
  int get hashCode => Object.hash(outcome, eatenByDogId);
}

/// Opens the "Who ate it?" bottom sheet for the treat event [eventId]
/// (the relay event id — `feedEventKey` of the row).
Future<void> showWhoAteItSheet(
  BuildContext context, {
  required String eventId,
  TreatReview? current,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (_) => WhoAteItSheet(eventId: eventId, current: current),
  );
}

class WhoAteItSheet extends ConsumerStatefulWidget {
  final String eventId;

  /// The row's review fields, used to pre-select until the evidence loads.
  final TreatReview? current;
  const WhoAteItSheet({super.key, required this.eventId, this.current});

  @override
  ConsumerState<WhoAteItSheet> createState() => _WhoAteItSheetState();
}

class _WhoAteItSheetState extends ConsumerState<WhoAteItSheet> {
  TreatEvidence? _evidence;
  bool _loading = true;
  bool _saving = false;
  bool _touched = false;
  WhoAteItChoice? _choice;
  int _page = 0;

  @override
  void initState() {
    super.initState();
    _choice = _choiceFor(
        widget.current?.eatenOutcome, widget.current?.eatenByDogId);
    _load();
  }

  static WhoAteItChoice? _choiceFor(EatenOutcome? outcome, String? dogId) {
    if (outcome == null) return null;
    if (outcome == EatenOutcome.eaten) {
      return dogId == null ? null : WhoAteItChoice(outcome, dogId);
    }
    return WhoAteItChoice(outcome);
  }

  Future<void> _load() async {
    final token = ref.read(authTokenProvider);
    TreatEvidence? ev;
    if (token != null) {
      try {
        ev = await ref
            .read(dogIdentityApiProvider)
            .getEvidence(token, widget.eventId);
      } on IdentityRefusal {
        ev = null; // shown as "No photos for this treat."; Save still works
      }
    }
    if (!mounted) return;
    setState(() {
      _evidence = ev;
      _loading = false;
      // The chosen row on the relay is the current attribution.
      if (!_touched && ev?.eatenOutcome != null) {
        _choice = _choiceFor(ev!.eatenOutcome, ev.eatenByDogId) ?? _choice;
      }
    });
  }

  Future<void> _save() async {
    final choice = _choice;
    final token = ref.read(authTokenProvider);
    if (choice == null || token == null || _saving) return;
    setState(() => _saving = true);
    final messenger = ScaffoldMessenger.of(context);
    final l = context.l10n;
    try {
      final review = await ref.read(dogIdentityApiProvider).postAttribution(
            token,
            widget.eventId,
            outcome: choice.outcome,
            eatenByDogId: choice.eatenByDogId,
          );
      ref
          .read(notificationsProvider.notifier)
          .applyTreatReview(widget.eventId, review);
      if (mounted) Navigator.of(context).pop();
    } on IdentityRefusal {
      messenger.showSnackBar(SnackBar(content: Text(l.identityFailed)));
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final w = context.wimz;
    final dogs = ref.watch(dogProfilesProvider);
    final stills = _evidence?.stills ?? const <EvidenceStill>[];

    Widget chip(String label, WhoAteItChoice value) => ChoiceChip(
          label: Text(label),
          selected: _choice == value,
          onSelected: _saving
              ? null
              : (_) => setState(() {
                    _touched = true;
                    _choice = value;
                  }),
        );

    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(
            16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                l.whoAteItTitle,
                style: Theme.of(context)
                    .textTheme
                    .titleLarge
                    ?.copyWith(fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 12),
              if (_loading)
                const SizedBox(
                  height: 120,
                  child: Center(child: CircularProgressIndicator()),
                )
              else if (stills.isEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 24),
                  child: Text(
                    l.whoAteItNoPhotos,
                    textAlign: TextAlign.center,
                    style: TextStyle(color: w.inkMuted),
                  ),
                )
              else ...[
                AspectRatio(
                  aspectRatio: 4 / 3,
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: PageView.builder(
                      itemCount: stills.length,
                      onPageChanged: (i) => setState(() => _page = i),
                      itemBuilder: (context, i) {
                        final url = absolutizeAttachmentUrl(stills[i].url);
                        return Container(
                          color: w.surfaceSunken,
                          child: url == null
                              ? Icon(Icons.broken_image_outlined,
                                  color: w.inkMuted)
                              : Image.network(
                                  url,
                                  key: ValueKey('evidence_still_$i'),
                                  fit: BoxFit.contain,
                                  gaplessPlayback: true,
                                  errorBuilder: (_, __, ___) => Icon(
                                      Icons.broken_image_outlined,
                                      color: w.inkMuted),
                                ),
                        );
                      },
                    ),
                  ),
                ),
                const SizedBox(height: 6),
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      l.whoAteItCaption(
                          ((stills[_page].offsetMs ?? 0) / 1000)
                              .toStringAsFixed(1)),
                      style: TextStyle(fontSize: 12, color: w.inkMuted),
                    ),
                    if (stills.length > 1) ...[
                      const SizedBox(width: 8),
                      Text(
                        '${_page + 1}/${stills.length}',
                        style: TextStyle(fontSize: 12, color: w.inkMuted),
                      ),
                    ],
                  ],
                ),
              ],
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                runSpacing: 4,
                children: [
                  for (final d in dogs)
                    chip(d.name, WhoAteItChoice(EatenOutcome.eaten, d.id)),
                  chip(l.whoAteItAnotherDog,
                      const WhoAteItChoice(EatenOutcome.eatenUnknownDog)),
                  chip(l.whoAteItNobody,
                      const WhoAteItChoice(EatenOutcome.notEaten)),
                  chip(l.whoAteItCantTell,
                      const WhoAteItChoice(EatenOutcome.cantTell)),
                ],
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _choice == null || _saving ? null : _save,
                child: _saving
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Text(l.save),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
