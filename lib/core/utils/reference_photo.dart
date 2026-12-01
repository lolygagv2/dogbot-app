import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:image/image.dart' as img;
import 'package:path_provider/path_provider.dart';

/// Dog Identity v1 constants (shared contract 1.0, C13).
const int kReferenceLongEdgePx = 1024; // REFERENCE_STORE_LONG_EDGE_PX
const int kReferenceJpegQuality = 85; // JPEG_QUALITY

/// Re-encodes [bytes] as a JPEG (quality 85) whose long edge is at most
/// 1024 px (downscale only). Null when the image cannot be decoded.
Uint8List? encodeReferenceJpeg(Uint8List bytes) {
  img.Image? decoded;
  try {
    decoded = img.decodeImage(bytes);
  } catch (_) {
    decoded = null; // truncated / not an image: the decoders can throw
  }
  if (decoded == null) return null;
  var image = img.bakeOrientation(decoded);
  final long = image.width > image.height ? image.width : image.height;
  if (long > kReferenceLongEdgePx) {
    image = image.width >= image.height
        ? img.copyResize(image,
            width: kReferenceLongEdgePx,
            interpolation: img.Interpolation.average)
        : img.copyResize(image,
            height: kReferenceLongEdgePx,
            interpolation: img.Interpolation.average);
  }
  return img.encodeJpg(image, quality: kReferenceJpegQuality);
}

/// Prepares the picked photo at [sourcePath] for upload as a reference
/// photo; returns the path of the JPEG, or null when it cannot be read.
Future<String?> prepareReferenceJpeg(String sourcePath) async {
  final bytes = await File(sourcePath).readAsBytes();
  final jpeg = await compute(encodeReferenceJpeg, bytes);
  if (jpeg == null) return null;
  final dir = await getTemporaryDirectory();
  final out = File(
      '${dir.path}/reference_${DateTime.now().microsecondsSinceEpoch}.jpg');
  await out.writeAsBytes(jpeg, flush: true);
  return out.path;
}
