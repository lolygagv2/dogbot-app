import 'package:freezed_annotation/freezed_annotation.dart';

part 'telemetry.freezed.dart';
part 'telemetry.g.dart';

/// Sentinel for "treat counter field never received". Robot commit 8e8c91c
/// (2026-08-30) inverted the metric: treats_given counts UP from zero (IR
/// beam-confirmed), treats_remaining is derived max(0, capacity - given) and
/// can no longer go negative. Older firmware can still send raw negatives —
/// treatsRemainingProvider clamps them; never render a negative.
const int kTreatCountUnknown = -9999;

/// Treat box capacity when the owner has not set one for the robot: the
/// original carousel, 4 wheels × 12 slots minus one pass-through slot per
/// wheel = 44. Boxes differ (the current one holds 33), so the real figure
/// is the per-robot setting in treatCapacityProvider (Morgan, 2026-12-14,
/// replacing the fixed 44 of 2026-09-04). The robot's `treat_capacity`
/// field is still not read; the app sends `capacity` on treat_counter_set.
const int kDefaultTreatCapacity = 44;
const int kMinTreatCapacity = 1;
const int kMaxTreatCapacity = 99;

/// Lenient int parse for robot/relay counter fields: int, num (37.0), or a
/// numeric string. Never throws — a bad type must not drop the whole frame.
int? asLenientInt(dynamic v) {
  if (v is int) return v;
  if (v is num) return v.toInt();
  if (v is String) return int.tryParse(v);
  return null;
}

/// Robot telemetry/status data from /telemetry endpoint
@freezed
class Telemetry with _$Telemetry {
  const factory Telemetry({
    @Default(0.0) double battery,
    @Default(0.0) double temperature,
    @Default('') String mode,
    @Default(false) bool dogDetected,
    String? currentBehavior,
    double? confidence,
    @Default(false) bool isCharging,
    @Default(kTreatCountUnknown) int treatsRemaining, // kTreatCountUnknown = not yet received
    @Default(kTreatCountUnknown) int treatsGiven, // counts up since last load/reset; read-only from robot
    DateTime? lastTreatTime,
    String? activeMissionId,
    String? connectionType, // "LAN" (P2P), "WAN" (TURN relay), or null
    String? swVersion, // OTA contract: robot's running release version; null until robot slice ships
    int? volume, // System audio volume 0-100; null if unavailable this cycle
    @Default({}) Map<String, dynamic> rawData,
  }) = _Telemetry;

  factory Telemetry.fromJson(Map<String, dynamic> json) =>
      _$TelemetryFromJson(json);

  /// Create from API response which may have nested structure
  factory Telemetry.fromApiResponse(Map<String, dynamic> json) {
    // Handle battery in multiple formats:
    // 1. Top-level number: {'battery': 95}
    // 2. Nested object: {'battery': {'level': 95, 'charging': true}}
    // 3. Top-level level key: {'level': 95, 'charging': true} (from battery events)
    double batteryLevel = 0.0;
    bool isCharging = false;

    // Format 3: Top-level 'level' key (battery event format)
    if (json.containsKey('level')) {
      batteryLevel = (json['level'] as num?)?.toDouble() ?? 0.0;
      isCharging = json['charging'] as bool? ?? false;
    } else {
      // Format 1 & 2: Check 'battery' key
      final batteryData = json['battery'];
      if (batteryData is num) {
        batteryLevel = batteryData.toDouble();
      } else if (batteryData is Map) {
        batteryLevel = (batteryData['level'] as num?)?.toDouble() ?? 0.0;
        isCharging = batteryData['charging'] as bool? ?? false;
      }
    }
    // Also check top-level charging flag
    isCharging = isCharging || (json['is_charging'] as bool? ?? json['charging'] as bool? ?? false);

    return Telemetry(
      battery: batteryLevel,
      temperature: (json['temperature'] as num?)?.toDouble() ??
          (json['temp'] as num?)?.toDouble() ??
          0.0,
      mode: json['mode'] as String? ?? '',
      dogDetected: json['dog_detected'] as bool? ??
          json['dogDetected'] as bool? ??
          false,
      currentBehavior:
          json['current_behavior'] as String? ?? json['behavior'] as String?,
      confidence: (json['confidence'] as num?)?.toDouble(),
      isCharging: isCharging,
      treatsRemaining: asLenientInt(json['treats_remaining']) ??
          asLenientInt(json['treatsRemaining']) ??
          kTreatCountUnknown, // field missing from this event
      treatsGiven: asLenientInt(json['treats_given']) ?? kTreatCountUnknown,
      activeMissionId: json['active_mission_id'] as String? ??
          json['activeMission'] as String?,
      connectionType: json['connection_type'] as String?,
      swVersion: json['sw_version'] as String?,
      volume: (json['volume'] as num?)?.toInt(),
      rawData: json,
    );
  }
}

/// Dog detection event data from WebSocket
@freezed
class Detection with _$Detection {
  const factory Detection({
    @Default(false) bool detected,
    String? behavior,
    double? confidence,
    List<double>? bbox, // [x, y, width, height]
    String? dogName, // from ArUco marker identification
    int? arucoId, // ArUco marker ID if identified
    // C1/C5: stable profile id per Workstream C. Null when robot has no
    // identification (no ArUco visible AND no in-session match).
    String? dogId,
    DateTime? timestamp,
  }) = _Detection;

  factory Detection.fromJson(Map<String, dynamic> json) =>
      _$DetectionFromJson(json);

  factory Detection.fromWsEvent(Map<String, dynamic> data) {
    return Detection(
      detected: data['detected'] as bool? ?? false,
      behavior: data['behavior'] as String?,
      confidence: (data['confidence'] as num?)?.toDouble(),
      bbox: (data['bbox'] as List<dynamic>?)
          ?.map((e) => (e as num).toDouble())
          .toList(),
      dogName: data['dog_name'] as String? ?? data['dogName'] as String?,
      arucoId: data['aruco_id'] as int? ?? data['arucoId'] as int?,
      dogId: data['dog_id'] as String? ?? data['dogId'] as String?,
      timestamp: DateTime.now(),
    );
  }

  /// Display name: from detection data, fallback to "Dog Detected" or "Unknown Dog"
  const Detection._();
  String get displayName {
    if (dogName != null && dogName!.isNotEmpty) return dogName!;
    if (detected) return 'Dog Detected';
    return '';
  }

  /// C5: stable map key for the multi-detection provider. Prefers dogId,
  /// falls back to aruco id, then to a sentinel "anon" so unidentified dogs
  /// still get a slot.
  String get trackKey {
    if (dogId != null && dogId!.isNotEmpty) return dogId!;
    if (arucoId != null) return 'aruco_$arucoId';
    return 'anon';
  }
}
