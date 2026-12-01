import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/constants/api_endpoints.dart';
import '../../core/network/dio_client.dart';
import '../../core/utils/conn_trace.dart';
import '../../core/utils/relay_error.dart';
import '../models/dog_identity.dart';

final dogIdentityApiProvider = Provider<DogIdentityApi>((ref) {
  return DogIdentityApi(ref.watch(dioClientProvider));
});

/// Dog Identity v1 app endpoints (shared contract 1.0, C15 rows 1-8).
///
/// Every call carries the user JWT. A C12 refusal — a 4xx whose body is
/// `{"detail": {"code": "<reason>", "refused": true, "reason": "<reason>"}}`
/// (relay 2026-12-01) — and any transport failure surface as
/// [IdentityRefusal]; callers branch on its `reason`.
class DogIdentityApi {
  final Dio _dio;
  DogIdentityApi(this._dio);

  Options _auth(String token) => Options(
        headers: {'Authorization': 'Bearer $token'},
        receiveTimeout: const Duration(seconds: 20),
      );

  /// The refusal reason in [body], if it is one. Accepts the contract
  /// shape and the relay's uniform error body (`detail.code`).
  static String? refusalReason(dynamic body) {
    if (body is! Map) return null;
    if (body['refused'] == true) return body['reason']?.toString() ?? '';
    final detail = body['detail'];
    if (detail is Map) {
      if (detail['refused'] == true || detail['reason'] != null) {
        return (detail['reason'] ?? detail['code'])?.toString();
      }
      return detail['code']?.toString();
    }
    return null;
  }

  Future<dynamic> _send(
    String what,
    Future<Response<dynamic>> Function() call,
  ) async {
    try {
      final r = await call();
      final reason = refusalReason(r.data);
      if (reason != null && r.data is Map && r.data['refused'] == true) {
        connTrace('identity', '$what refused: $reason');
        throw IdentityRefusal(reason, reason);
      }
      return r.data;
    } on DioException catch (e) {
      final reason = refusalReason(e.response?.data);
      final msg = relayErrorMessage(e);
      connTrace('identity',
          '$what failed: status=${e.response?.statusCode} reason=$reason $msg');
      throw IdentityRefusal(reason, msg);
    }
  }

  DogIdentity _identity(dynamic data, String dogId) {
    final id = DogIdentity.tryParse(data, dogId: dogId);
    if (id == null) throw const IdentityRefusal(null, 'unusable response');
    return id;
  }

  DogReference _reference(dynamic data) {
    final ref = data is Map ? DogReference.tryParse(data) : null;
    if (ref == null) throw const IdentityRefusal(null, 'unusable response');
    return ref;
  }

  /// The Dog Identity part of `GET /api/dogs/{dog_id}/status` (flag +
  /// override fields). Null when the status cannot be fetched.
  Future<DogIdentityStatus?> getStatus(String token, String dogId) async {
    try {
      final r = await _dio.get(ApiEndpoints.dogStatus(dogId),
          options: _auth(token));
      return DogIdentityStatus.tryParse(r.data);
    } on DioException catch (e) {
      connTrace('identity',
          'GET status dog=$dogId failed: status=${e.response?.statusCode}');
      return null;
    }
  }

  /// Row 1.
  Future<DogIdentity> getIdentity(String token, String dogId) async => _identity(
      await _send('GET identity',
          () => _dio.get(ApiEndpoints.dogIdentity(dogId), options: _auth(token))),
      dogId);

  /// Row 2.
  Future<DogIdentity> putMarks(
          String token, String dogId, String marksOwner) async =>
      _identity(
          await _send(
              'PUT marks',
              () => _dio.put(ApiEndpoints.dogIdentityMarks(dogId),
                  data: {'marks_owner': marksOwner}, options: _auth(token))),
          dogId);

  /// Row 3. [jpegPath] must already be a JPEG (quality 85, long edge
  /// 1024 px). Refused with `reference_limit` when the dog has 6.
  Future<DogReference> addReference(
      String token, String dogId, String jpegPath) async {
    final form = FormData.fromMap({
      'file': await MultipartFile.fromFile(jpegPath,
          filename: 'reference.jpg',
          contentType: DioMediaType('image', 'jpeg')),
    });
    return _reference(await _send(
        'POST reference',
        () => _dio.post(ApiEndpoints.dogIdentityReferences(dogId),
            data: form,
            options: _auth(token).copyWith(
              sendTimeout: const Duration(minutes: 1),
              receiveTimeout: const Duration(minutes: 1),
            ))));
  }

  /// Row 4.
  Future<DogReference> confirmReference(
          String token, String dogId, String refId) async =>
      _reference(await _send(
          'POST confirm',
          () => _dio.post(
              ApiEndpoints.dogIdentityReferenceConfirm(dogId, refId),
              options: _auth(token))));

  /// Row 5.
  Future<void> deleteReference(
      String token, String dogId, String refId) async {
    await _send(
        'DELETE reference',
        () => _dio.delete(ApiEndpoints.dogIdentityReference(dogId, refId),
            options: _auth(token)));
  }

  /// Row 6. Refused with `not_a_treat_event` for other event types.
  Future<TreatEvidence> getEvidence(String token, String eventId) async {
    final data = await _send(
        'GET evidence',
        () => _dio.get(ApiEndpoints.eventEvidence(eventId),
            options: _auth(token)));
    final ev = TreatEvidence.tryParse(data, eventId: eventId);
    if (ev == null) throw const IdentityRefusal(null, 'unusable response');
    return ev;
  }

  /// Row 7. Answers the treat event with the 7 fields from C5.
  Future<TreatReview> postAttribution(
    String token,
    String eventId, {
    required EatenOutcome outcome,
    String? eatenByDogId,
  }) async {
    final data = await _send(
        'POST attribution',
        () => _dio.post(ApiEndpoints.eventAttribution(eventId),
            data: {'outcome': outcome.wire, 'eaten_by_dog_id': eatenByDogId},
            options: _auth(token)));
    final review = data is Map
        ? TreatReview.fromEvent(data.cast<String, dynamic>())
        : null;
    if (review == null) throw const IdentityRefusal(null, 'unusable response');
    return review;
  }

  /// Row 8. `{"cleared": true|false}`; refused with `robot_offline`.
  Future<bool> clearOverride(String token) async {
    final data = await _send('POST override/clear',
        () => _dio.post(ApiEndpoints.overrideClear, options: _auth(token)));
    return data is Map && data['cleared'] == true;
  }
}
