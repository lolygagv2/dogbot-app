// APP1 (contract C3, C5, C14): status + treat fields parse leniently.
import 'package:flutter_test/flutter_test.dart';
import 'package:wimz_app/data/models/dog_identity.dart';
import 'package:wimz_app/data/models/event_media.dart';

import 'fixtures.dart';

void main() {
  final ends = DateTime.utc(2026, 12, 1, 20, 40);

  test('status: flag and the 7 override fields', () {
    final rs = DogIdentityStatus.tryParse(statusFixture(enabled: true, expiresAt: ends))!;
    expect(rs.enabled, isTrue);
    expect(rs.overrideId, isNotNull);
    expect(rs.overrideDogId, bezik.id);
    expect(rs.overrideExpiresAt, ends);
    expect(rs.overrideSetBy, 'assistant:Claude');
    expect(rs.overrideSetByName, 'Claude');
    expect(rs.overrideReason, 'Bezik ate the last 3 treats');
    expect(rs.activeDogId, bezik.id);
    expect(rs.activeDogSource, 'override');
    expect(rs.hasLiveOverride(ends.subtract(const Duration(minutes: 20))), isTrue);
    expect(rs.hasLiveOverride(ends), isFalse);
  });

  test('status: absent flag means false; absent fields are null', () {
    final rs = DogIdentityStatus.tryParse({'mode': 'idle'})!;
    expect(rs.enabled, isFalse);
    expect(rs.overrideDogId, isNull);
    expect(rs.overrideExpiresAt, isNull);
    expect(rs.activeDogSource, isNull);
    expect(rs.hasLiveOverride(DateTime.now()), isFalse);
  });

  test('status: an unknown active_dog_source is treated as absent', () {
    final rs = DogIdentityStatus.tryParse({
      'mode': 'idle',
      'active_dog_id': 'x',
      'active_dog_source': 'telepathy',
      'dog_identity_enabled': 'yes', // not the boolean true
    })!;
    expect(rs.activeDogSource, isNull);
    expect(rs.activeDogId, 'x');
    expect(rs.enabled, isFalse);
  });

  test('treat event: the 7 review fields', () {
    final r = TreatReview.fromEvent(treatFixture())!;
    expect(r.intendedForDogId, elsa.id);
    expect(r.eatenOutcome, EatenOutcome.eaten);
    expect(r.eatenByDogId, bezik.id);
    expect(r.eatenConfidence, 0.92);
    expect(r.eatenSource, 'assistant');
    expect(r.effectiveDogId, bezik.id);
    expect(r.photoCount, 3);
    // Round-trips through the feed row's metadata.
    expect(TreatReview.tryParse(r.toJson())!.eatenOutcome, EatenOutcome.eaten);
  });

  test('treat event: absent fields, absent photo_count means 0', () {
    expect(TreatReview.fromEvent({'event_id': 'e', 'type': 'treat'}), isNull);
    final r = TreatReview.fromEvent({'intended_for_dog_id': elsa.id})!;
    expect(r.photoCount, 0);
    expect(r.eatenOutcome, isNull);
  });

  test('treat event: an unknown eaten_outcome is treated as absent', () {
    final r = TreatReview.fromEvent(
        {...treatFixture(), 'eaten_outcome': 'shared_between_dogs'})!;
    expect(r.eatenOutcome, isNull);
    expect(r.photoCount, 3);
  });

  test('event record carries the review only for treat events', () {
    expect(EventMedia.fromEvent(treatFixture())!.review, isNotNull);
    expect(EventMedia.fromEvent(treatFixture())!.isUseful, isTrue);
    expect(
        EventMedia.fromEvent({...treatFixture(), 'type': 'bark_episode'})!
            .review,
        isNull);
  });

  test('evidence: stills sorted by photo_index, attribution optional', () {
    final ev = TreatEvidence.tryParse(evidenceFixture(), eventId: 'e')!;
    expect(ev.stills.map((s) => s.photoIndex), [0, 1, 2]);
    expect(ev.eatenByDogId, bezik.id);
    final none = TreatEvidence.tryParse(evidenceFixture(stills: 0), eventId: 'e')!;
    expect(none.stills, isEmpty);
    expect(none.eatenOutcome, isNull);
  });

  test('identity object', () {
    final id = DogIdentity.tryParse(identityFixture(
      marksOwner: 'gold ears',
      marksAssistant: 'slimmer',
      nameCallRecorded: true,
      references: [
        referenceFixture('r1'),
        referenceFixture('r2', ownerConfirmed: false),
        {'photo_id': 'no ref id'},
      ],
    ))!;
    expect(id.marksOwner, 'gold ears');
    expect(id.marksAssistant, 'slimmer');
    expect(id.nameCallRecorded, isTrue);
    expect(id.references, hasLength(2));
    expect(id.references[1].ownerConfirmed, isFalse);
    expect(id.references[1].addedBy, 'assistant:Claude');
  });
}
