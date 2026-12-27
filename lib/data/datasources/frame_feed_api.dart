import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/constants/api_endpoints.dart';
import '../../core/network/dio_client.dart';
import '../../core/utils/conn_trace.dart';
import '../../core/utils/relay_error.dart';
import '../models/frame_feed.dart';
import 'dog_identity_api.dart' show DogIdentityApi;

final frameFeedApiProvider = Provider<FrameFeedApi>((ref) {
  return FrameFeedApi(ref.watch(dioClientProvider));
});

/// Frame Feed v1 app endpoints (shared contract 1.0, F8 rows 1-2). User JWT.
/// Both bodies carry `device_id` exactly as the treat button's
/// `dispense_treat` frame does: top-level, the robot the app is controlling
/// (the WebSocket client's target). Without it the relay would pick the
/// first paired robot that is online. A
/// refusal (existing shape: `refused: true` + `reason`, in the body or under
/// `detail`) and any transport failure surface as [FrameFeedRefusal].
class FrameFeedApi {
  final Dio? _dio;
  FrameFeedApi(Dio this._dio);

  /// For test fakes that override both calls.
  FrameFeedApi.fake() : _dio = null;

  /// The relay waits up to 10 s for the tag_burst reply
  /// (FF_TAG_REPLY_TIMEOUT_S), longer when it first wakes a sleeping robot.
  static const tagBurstTimeout = Duration(seconds: 30);
  static const enabledTimeout = Duration(seconds: 20);

  Future<Map> _post(
    String path,
    String token,
    String? deviceId,
    Map<String, dynamic> body, {
    required Duration timeout,
  }) async {
    try {
      final r = await _dio!.post(
        path,
        data: {...body, if (deviceId != null) 'device_id': deviceId},
        options: Options(
          headers: {'Authorization': 'Bearer $token'},
          receiveTimeout: timeout,
        ),
      );
      final data = r.data;
      // A refusal is normally a 4xx with `detail.refused` / `detail.reason`
      // (the catch below); also honoured on a 2xx, top level or `detail`.
      final detail = data is Map ? data['detail'] : null;
      if (data is Map &&
          (data['refused'] == true ||
              (detail is Map && detail['refused'] == true))) {
        final reason = DogIdentityApi.refusalReason(data);
        connTrace('frame-feed', 'POST $path refused: $reason');
        throw FrameFeedRefusal(reason, reason ?? 'refused');
      }
      if (data is! Map) throw const FrameFeedRefusal(null, 'unusable response');
      return data;
    } on DioException catch (e) {
      final reason = DogIdentityApi.refusalReason(e.response?.data);
      final msg = relayErrorMessage(e);
      connTrace('frame-feed',
          'POST $path failed: status=${e.response?.statusCode} reason=$reason $msg');
      throw FrameFeedRefusal(reason, msg);
    }
  }

  /// Row 1. `{"enabled": bool}` → `{"frame_feed_enabled": bool}`.
  Future<bool> setEnabled(String token, bool enabled,
      {required String? deviceId}) async {
    final data = await _post(
        ApiEndpoints.frameFeedEnabled, token, deviceId, {'enabled': enabled},
        timeout: enabledTimeout);
    final v = data['frame_feed_enabled'];
    if (v is! bool) throw const FrameFeedRefusal(null, 'unusable response');
    connTrace('frame-feed', 'enabled → $v');
    return v;
  }

  /// Row 2. `{"tag_text": "..."}` → `{"burst_id", "frames_saved"}`, sent by
  /// the robot when the 6 s burst is finished.
  Future<TagBurstResult> tagBurst(String token, String tagText,
      {required String? deviceId}) async {
    final data = await _post(
        ApiEndpoints.frameFeedTagBurst, token, deviceId, {'tag_text': tagText},
        timeout: tagBurstTimeout);
    final n = data['frames_saved'];
    final result = TagBurstResult(
      burstId: data['burst_id']?.toString(),
      framesSaved: n is num ? n.toInt() : int.tryParse('${n ?? ''}') ?? 0,
    );
    connTrace('frame-feed',
        'tag-burst burst=${result.burstId} frames=${result.framesSaved}');
    return result;
  }
}
