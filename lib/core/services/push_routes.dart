/// Maps a relay push payload's `data` to the in-app route a tap should open.
///
/// Relay pushes (PUSH_NOTIFICATIONS_CONTRACT) carry `data: {type, dog_id,
/// kind?, actor?}`. Known kinds:
/// - `treat_limit_raised` (brief 2026-11-09 §5): Claude / the voice agent
///   raised a cap → Settings → Daily treat limit, so the owner can put it
///   back.
/// - `dog_override_set` (Dog Identity v1, relay brief 2026-12-01 §6): an
///   assistant set a temporary dog override → Home, where the override
///   banner (with Cancel) sits under the dog picker.
/// - `silent_guardian` / `sound_alert` (type `alert`, auto checks): WIM-Z
///   checked in by itself. Data also carries `device_id, label, image_url,
///   dog_visible`. Lands on the Notifications tab with the photo opened
///   over it; `sound_alert` also offers Start Silent Guardian.
/// Anything else lands on the Notifications tab; null when the payload
/// isn't a relay push at all.
String? pushRouteFor(Map<String, dynamic>? data) {
  if (data == null || data.isEmpty) return null;
  final kind = data['kind']?.toString();
  switch (kind) {
    case kPushKindTreatLimitRaised:
      return kSettingsTreatLimitRoute;
    case kPushKindDogOverrideSet:
      return kHomeRoute;
  }
  final type = data['type']?.toString();
  if (type == null || type.isEmpty) return null;
  return '/activity';
}

const String kPushKindTreatLimitRaised = 'treat_limit_raised';
const String kPushKindDogOverrideSet = 'dog_override_set';
const String kPushTypeAlert = 'alert';
const String kPushKindSilentGuardian = 'silent_guardian';
const String kPushKindSoundAlert = 'sound_alert';
const String kHomeRoute = '/home';

/// Settings screen with the Daily treat limit tile scrolled into view and
/// highlighted (`focus` query param read by SettingsScreen).
const String kSettingsTreatLimitRoute = '/settings?focus=treat_limit';
const String kSettingsFocusTreatLimit = 'treat_limit';
