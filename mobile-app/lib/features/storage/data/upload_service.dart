import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/api_endpoints.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/network/providers.dart';

/// Storage categories recognised by the backend (`storage.constants.ts`).
/// The two must stay in sync; unknown values are rejected by the API.
class StorageCategory {
  StorageCategory._();

  static const String customerProfile = 'customer-profile';
  static const String workerProfile = 'worker-profile';
  static const String workerPortfolio = 'worker-portfolio';
  static const String workerPaymentQr = 'worker-payment-qr';
  static const String jobImage = 'job-image';
  static const String workEvidence = 'work-evidence';
  static const String chatAttachment = 'chat-attachment';
  static const String chatVoice = 'chat-voice';
  static const String document = 'document';
}

/// A file that has been uploaded to Cloudflare R2 and confirmed by the backend.
class StoredFile {
  const StoredFile({
    required this.fileId,
    required this.url,
    required this.objectKey,
    required this.mimeType,
    required this.sizeBytes,
    required this.visibility,
  });

  final String fileId;

  /// Authorised, display-ready URL. Public files resolve to the R2 public base
  /// URL; private files resolve to the backend content endpoint which authorises
  /// the request and redirects to a short-lived presigned URL.
  final String url;
  final String objectKey;
  final String mimeType;
  final int sizeBytes;
  final String visibility;

  bool get isPublic => visibility == 'PUBLIC';

  factory StoredFile.fromJson(Map<String, dynamic> json) {
    return StoredFile(
      fileId: json['fileId'] as String,
      url: (json['url'] as String?) ?? '',
      objectKey: (json['objectKey'] as String?) ?? '',
      mimeType: (json['mimeType'] as String?) ?? '',
      sizeBytes: (json['sizeBytes'] as num?)?.toInt() ?? 0,
      visibility: (json['visibility'] as String?) ?? 'PRIVATE',
    );
  }
}

/// Uploads files directly to Cloudflare R2 using short-lived presigned URLs
/// issued by the backend. R2 credentials never reach the device — the device
/// only ever sees a presigned URL scoped to a single object.
class UploadService {
  UploadService({required DioClient dioClient}) : _dio = dioClient.raw;

  final Dio _dio;

  /// Reused for the raw R2 byte PUT. A bare client (no auth interceptor) so the
  /// mobile JWT is never sent to Cloudflare, and created once so we don't
  /// allocate a new HTTP client on every upload.
  final Dio _storageDio = Dio(
    BaseOptions(
      connectTimeout: const Duration(seconds: 30),
      receiveTimeout: const Duration(seconds: 60),
      sendTimeout: const Duration(seconds: 120),
    ),
  );

  static const Map<String, String> _mimeByExtension = {
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'png': 'image/png',
    'webp': 'image/webp',
    'gif': 'image/gif',
    'heic': 'image/heic',
    'heif': 'image/heif',
    'pdf': 'application/pdf',
    'm4a': 'audio/mp4',
    'mp4': 'audio/mp4',
    'aac': 'audio/aac',
    'mp3': 'audio/mpeg',
    'ogg': 'audio/ogg',
    'webm': 'audio/webm',
    'wav': 'audio/wav',
  };

  /// Resolves a MIME type from a filename extension (defaults to JPEG).
  String mimeFor(String filename) {
    final dot = filename.lastIndexOf('.');
    final ext = dot >= 0 ? filename.substring(dot + 1).toLowerCase() : '';
    return _mimeByExtension[ext] ?? 'image/jpeg';
  }

  /// Requests authorization, uploads the bytes to R2, then confirms the upload.
  Future<StoredFile> uploadImage({
    required File file,
    required String category,
    String? filename,
    String? entityType,
    String? entityId,
    void Function(double progress)? onProgress,
    CancelToken? cancelToken,
  }) {
    return uploadFile(
      file: file,
      category: category,
      filename: filename,
      entityType: entityType,
      entityId: entityId,
      onProgress: onProgress,
      cancelToken: cancelToken,
    );
  }

  /// Generic R2 presigned upload + confirmation for images, documents, or audio.
  Future<StoredFile> uploadFile({
    required File file,
    required String category,
    String? filename,
    String? contentTypeOverride,
    String? entityType,
    String? entityId,
    void Function(double progress)? onProgress,
    CancelToken? cancelToken,
  }) async {
    final name = filename ?? _basename(file.path);
    final contentType = contentTypeOverride ?? mimeFor(name);
    final bytes = await file.readAsBytes();

    var intent = await _createIntent(
      category: category,
      filename: name,
      contentType: contentType,
      sizeBytes: bytes.length,
      entityType: entityType,
      entityId: entityId,
    );

    try {
      await _putToStorage(
        uploadUrl: intent.uploadUrl,
        contentType: intent.contentType,
        bytes: bytes,
        onProgress: onProgress,
        cancelToken: cancelToken,
      );
    } on DioException catch (err) {
      // The presigned PUT URL is short-lived (5 min). If it expired between
      // requesting and uploading, request a fresh one and try once more.
      if (err.response?.statusCode == 403) {
        intent = await _createIntent(
          category: category,
          filename: name,
          contentType: contentType,
          sizeBytes: bytes.length,
          entityType: entityType,
          entityId: entityId,
        );
        await _putToStorage(
          uploadUrl: intent.uploadUrl,
          contentType: intent.contentType,
          bytes: bytes,
          onProgress: onProgress,
          cancelToken: cancelToken,
        );
      } else {
        rethrow;
      }
    }

    return _confirm(intent.fileId);
  }

  Future<StoredFile> _confirm(String fileId) async {
    try {
      final res = await _dio.post(ApiEndpoints.storageConfirm(fileId));
      return StoredFile.fromJson(res.data['data'] as Map<String, dynamic>);
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  /// Deletes a file the caller owns (or an admin may delete). Removes the object
  /// from R2 and soft-deletes the metadata record.
  Future<void> delete(String fileId) async {
    try {
      await _dio.delete(ApiEndpoints.storageFile(fileId));
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  /// Resolves a short-lived presigned download URL for a private file (e.g.
  /// voice messages or QR codes) after backend participant authorization.
  Future<String> getSignedUrl(String fileId) async {
    try {
      final res = await _dio.get(ApiEndpoints.storageFileSignedUrl(fileId));
      final data = res.data['data'] as Map<String, dynamic>;
      return data['url'] as String;
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  /// Lists confirmed files, optionally filtered by entity/category.
  Future<List<StoredFile>> listFiles({String? entityType, String? entityId, String? category}) async {
    try {
      final res = await _dio.get(
        ApiEndpoints.storageFiles,
        queryParameters: {
          if (entityType != null && entityType.isNotEmpty) 'entityType': entityType,
          if (entityId != null && entityId.isNotEmpty) 'entityId': entityId,
          if (category != null && category.isNotEmpty) 'category': category,
        },
      );
      return (res.data['data'] as List<dynamic>)
          .map((e) => StoredFile.fromJson(e as Map<String, dynamic>))
          .toList();
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  // ---------------------------------------------------------------------------

  Future<_UploadIntent> _createIntent({
    required String category,
    required String filename,
    required String contentType,
    required int sizeBytes,
    String? entityType,
    String? entityId,
  }) async {
    try {
      final res = await _dio.post(ApiEndpoints.storageUploads, data: {
        'category': category,
        'filename': filename,
        'contentType': contentType,
        'sizeBytes': sizeBytes,
        if (entityType != null && entityType.isNotEmpty) 'entityType': entityType,
        if (entityId != null && entityId.isNotEmpty) 'entityId': entityId,
      });
      final data = res.data['data'] as Map<String, dynamic>;
      final headers = (data['headers'] as Map<String, dynamic>?) ?? const {};
      return _UploadIntent(
        fileId: data['fileId'] as String,
        uploadUrl: data['uploadUrl'] as String,
        contentType: (headers['Content-Type'] as String?) ?? contentType,
      );
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  /// Performs the actual byte upload. A bare Dio instance (no auth interceptor)
  /// talks to R2 so the mobile JWT is never sent to Cloudflare.
  Future<void> _putToStorage({
    required String uploadUrl,
    required String contentType,
    required List<int> bytes,
    void Function(double progress)? onProgress,
    CancelToken? cancelToken,
  }) async {
    await _storageDio.put(
      uploadUrl,
      data: bytes,
      options: Options(
        headers: {'Content-Type': contentType},
        // Presigned URL already carries its own signature in the query string.
        validateStatus: (status) => status != null && status >= 200 && status < 300,
      ),
      onSendProgress: (sent, total) {
        if (onProgress != null && total > 0) {
          onProgress((sent / total).clamp(0.0, 1.0));
        }
      },
      cancelToken: cancelToken,
    );
  }

  static String _basename(String path) {
    final normalized = path.replaceAll('\\', '/');
    final idx = normalized.lastIndexOf('/');
    return idx >= 0 ? normalized.substring(idx + 1) : normalized;
  }
}

class _UploadIntent {
  const _UploadIntent({required this.fileId, required this.uploadUrl, required this.contentType});
  final String fileId;
  final String uploadUrl;
  final String contentType;
}

final uploadServiceProvider = Provider<UploadService>((ref) {
  return UploadService(dioClient: ref.watch(dioClientProvider));
});
