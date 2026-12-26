import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:wimz_app/data/models/daily_summary.dart';
import 'package:wimz_app/domain/providers/notifications_provider.dart';
import 'package:wimz_app/domain/providers/volume_provider.dart';
import 'package:wimz_app/l10n/app_localizations.dart';
import 'package:wimz_app/l10n/model_labels.dart';

void main() {
  final l = lookupAppLocalizations(const Locale('en'));

  group('music feed row', () {
    test('stop row shows, with its length in words', () {
      final r = MusicFeedRow.fromActivity(
        {'id': 'm2', 'type': 'music'},
        {'action': 'stop', 'track': 'song_calm_01', 'duration_s': 80},
      );
      expect(r.isStop, isTrue);
      expect(musicPlayedLabel(l, r.durationS), 'Calming music, 1 min 20 s');
      expect(r.trackName, 'Song calm 01');
    });

    test('start row is hidden', () {
      final r = MusicFeedRow.fromActivity(
          {'type': 'music'}, {'action': 'start', 'track': 'song_calm_01'});
      expect(r.isStop, isFalse);
    });

    test('length may sit on the row; no length → plain label', () {
      final onRow = MusicFeedRow.fromActivity(
          {'type': 'music', 'duration_s': 45.4}, {'action': 'stop'});
      expect(musicPlayedLabel(l, onRow.durationS), 'Calming music, 45 s');
      final none = MusicFeedRow.fromActivity({}, {'action': 'stop'});
      expect(none.isStop, isTrue);
      expect(musicPlayedLabel(l, none.durationS), 'Calming music');
    });

    test('a file path is never shown as the track name', () {
      expect(musicTrackDisplayName('/home/morgan/dogbot/audio/calm-piano_2.mp3'),
          'Calm piano 2');
      expect(musicTrackDisplayName(r'C:\audio\rain.wav'), 'Rain');
      expect(musicTrackDisplayName('  '), isNull);
      expect(musicTrackDisplayName(null), isNull);
    });

    test('duration words', () {
      expect(durationWordsLabel(l, 120), '2 min');
      expect(durationWordsLabel(l, 3900), '1 h 5 min');
    });
  });

  test('day summary reads the music-used count when the relay sends it', () {
    DailyStats stats(Map<String, dynamic> totals) => DailyStats.fromRelay(
        counts: const {'intervention': 7, 'music': 2},
        totals: totals,
        settle: const {});
    final without = stats({
      'music_s': 160,
      'interventions_by_kind': {'music': 5},
    });
    expect(without.musicUsed, isNull);
    expect(without.musicPlays, 2);
    expect(without.musicSeconds, 160);
    expect(without.guardianInterventions, 7);
    expect(stats({'music_used': 3}).musicUsed, 3);
  });

  test('volume report: volume or level, flat or nested, 0-100 only', () {
    expect(VolumeNotifier.reportedVolume({'volume': 40}), 40);
    expect(VolumeNotifier.reportedVolume({'level': 55.0}), 55);
    expect(VolumeNotifier.reportedVolume({'data': {'volume': 20}}), 20);
    expect(VolumeNotifier.reportedVolume({'volume': 140}), isNull);
    expect(VolumeNotifier.reportedVolume({'playing': true}), isNull);
  });
}
