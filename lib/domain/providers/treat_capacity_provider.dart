import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/utils/conn_trace.dart';
import '../../data/models/telemetry.dart';
import 'device_provider.dart';

/// How many treats the selected robot's box holds.
///
/// The box is no longer one fixed size (2026-12-14: the current box holds 33,
/// the older carousel 44), so the owner sets it per robot in the treat sheet.
/// Stored on this phone under the robot's device id; a robot with no stored
/// value uses [kDefaultTreatCapacity]. The app sends the value as `capacity`
/// on every treat_counter_set so the robot's own counter uses the same size.
final treatCapacityProvider =
    StateNotifierProvider<TreatCapacityNotifier, int>((ref) {
  final deviceId = ref.watch(deviceIdProvider);
  return TreatCapacityNotifier(deviceId);
});

class TreatCapacityNotifier extends StateNotifier<int> {
  final String _deviceId;

  TreatCapacityNotifier(this._deviceId) : super(kDefaultTreatCapacity) {
    _load();
  }

  static String _key(String deviceId) => 'treat_capacity_$deviceId';

  Future<void> _load() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getInt(_key(_deviceId));
    if (!mounted || saved == null) return;
    state = saved.clamp(kMinTreatCapacity, kMaxTreatCapacity);
  }

  Future<void> setCapacity(int capacity) async {
    final next = capacity.clamp(kMinTreatCapacity, kMaxTreatCapacity);
    state = next;
    connTrace('treat-capacity', 'device=$_deviceId capacity=$next');
    final prefs = await SharedPreferences.getInstance();
    await prefs.setInt(_key(_deviceId), next);
  }
}
