/// Frame Feed v1 (shared contract 1.0, 2026-12-26).
///
/// The frame feed part of the relay's status payload for the app (F5).
/// While the relay flag is off none of the fields are sent: absent means
/// false / 0.
class FrameFeedStatus {
  /// `frame_feed_available`: THE gate for every piece of Frame Feed UI.
  final bool available;

  /// `frame_feed_enabled`: the robot's own switch.
  final bool enabled;

  /// `frame_feed_saved_today` / `frame_feed_sent_today`.
  final int savedToday;
  final int sentToday;

  const FrameFeedStatus({
    this.available = false,
    this.enabled = false,
    this.savedToday = 0,
    this.sentToday = 0,
  });

  static FrameFeedStatus parse(dynamic j) {
    if (j is! Map) return const FrameFeedStatus();
    int count(dynamic v) =>
        (v is num ? v.toInt() : int.tryParse('${v ?? ''}')) ?? 0;
    return FrameFeedStatus(
      available: j['frame_feed_available'] == true,
      enabled: j['frame_feed_enabled'] == true,
      savedToday: count(j['frame_feed_saved_today']),
      sentToday: count(j['frame_feed_sent_today']),
    );
  }

  /// "Record trick" is offered: feature available and the robot switch on.
  bool get canRecord => available && enabled;

  @override
  bool operator ==(Object other) =>
      other is FrameFeedStatus &&
      other.available == available &&
      other.enabled == enabled &&
      other.savedToday == savedToday &&
      other.sentToday == sentToday;

  @override
  int get hashCode => Object.hash(available, enabled, savedToday, sentToday);

  @override
  String toString() => 'frame_feed=${available ? 'available' : 'hidden'} '
      'enabled=$enabled saved=$savedToday sent=$sentToday';
}

/// F9 refusal reasons the app branches on.
class FrameFeedReason {
  static const robotOffline = 'robot_offline';
  static const robotTimeout = 'robot_timeout';
  static const featureDisabled = 'feature_disabled';
  static const rateLimited = 'rate_limited';
  static const invalidTagText = 'invalid_tag_text';
}

/// F10 FF_TAG_TEXT_MAX_CHARS / FF_TAG_BURST_S.
const int kFrameFeedTagTextMaxChars = 40;
const int kFrameFeedTagBurstSeconds = 6;

/// A refused F8 call ([reason] from F9), or a transport failure (null
/// reason).
class FrameFeedRefusal implements Exception {
  final String? reason;
  final String message;
  const FrameFeedRefusal(this.reason, this.message);

  bool get robotUnreachable =>
      reason == FrameFeedReason.robotOffline ||
      reason == FrameFeedReason.robotTimeout;

  @override
  String toString() => reason ?? message;
}

/// F8 row 2 reply: `{"burst_id": "...", "frames_saved": <integer>}`.
class TagBurstResult {
  final String? burstId;
  final int framesSaved;
  const TagBurstResult({this.burstId, this.framesSaved = 0});
}
