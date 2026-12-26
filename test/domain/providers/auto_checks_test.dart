import 'package:flutter_test/flutter_test.dart';
import 'package:wimz_app/core/services/push_routes.dart';
import 'package:wimz_app/data/models/notification_event.dart'
    show attachmentBaseUrl;
import 'package:wimz_app/domain/providers/auto_checks_provider.dart';
import 'package:wimz_app/domain/providers/foreground_push_provider.dart';

/// Relay `auto_checks` setting ({sg_photo, sound_alerts}) and the alert
/// pushes it produces (data.type "alert", kind silent_guardian|sound_alert).
void main() {
  group('AutoChecks', () {
    test('both off by default, and the PUT body names both', () {
      const a = AutoChecks();
      expect(a.sgPhoto, isFalse);
      expect(a.soundAlerts, isFalse);
      expect(a.toJson(), {'sg_photo': false, 'sound_alerts': false});
    });

    test('changing one field keeps the rest of the object', () {
      final a = const AutoChecks({'sg_photo': true, 'future_field': 3})
          .withField(AutoChecks.kSoundAlerts, true);
      expect(a.toJson(),
          {'sg_photo': true, 'sound_alerts': true, 'future_field': 3});
    });

    test('only a real true counts as on', () {
      expect(const AutoChecks({'sg_photo': 'yes'}).sgPhoto, isFalse);
    });
  });

  group('alert pushes', () {
    setUp(() => attachmentBaseUrl = 'https://relay.test');

    Map<String, dynamic> data(String kind, {String image = '/media/a.jpg'}) => {
          'type': 'alert',
          'kind': kind,
          'dog_id': 'd1',
          'device_id': 'wimz_1',
          'label': 'glass breaking',
          'image_url': image,
          'dog_visible': 'true',
        };

    test('silent_guardian: opens the photo, no Start action', () {
      final p = ForegroundPush.fromParts(
          title: 't', body: 'b', data: data(kPushKindSilentGuardian))!;
      expect(p.imageUrl, 'https://relay.test/media/a.jpg');
      expect(p.deviceId, 'wimz_1');
      expect(p.label, 'glass breaking');
      expect(p.dogVisible, isTrue);
      expect(p.opensOnTap, isTrue);
      expect(p.isSoundAlert, isFalse);
    });

    test('sound_alert offers Start Silent Guardian even with no photo', () {
      final p = ForegroundPush.fromParts(
          title: 't', body: 'b', data: data(kPushKindSoundAlert, image: ''))!;
      expect(p.hasMedia, isFalse);
      expect(p.isSoundAlert, isTrue);
      expect(p.opensOnTap, isTrue);
    });

    test('routes to the Notifications tab', () {
      expect(pushRouteFor(data(kPushKindSoundAlert)), '/activity');
    });

    test('other pushes carry no alert fields', () {
      final p = ForegroundPush.fromParts(title: 't', data: {'type': 'bark'})!;
      expect(p.kind, isNull);
      expect(p.dogVisible, isNull);
      expect(p.opensOnTap, isFalse);
    });
  });
}
