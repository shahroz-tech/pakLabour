import 'dart:async';
import 'package:dio/dio.dart';
import '../constants/api_endpoints.dart';
import '../errors/api_exception.dart';
import '../storage/secure_storage_service.dart';

class DioClient {
  DioClient({
    required SecureStorageService storage,
    void Function()? onSessionExpired,
  })  : _storage = storage,
        _onSessionExpired = onSessionExpired {
    _dio = Dio(
      BaseOptions(
        baseUrl: ApiEndpoints.baseUrl,
        connectTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 20),
        sendTimeout: const Duration(seconds: 20),
        headers: {'Content-Type': 'application/json'},
      ),
    );

    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final skipAuth = options.extra['skipAuth'] == true;
          if (!skipAuth) {
            final token = await _storage.getAccessToken();
            if (token != null && token.isNotEmpty) {
              options.headers['Authorization'] = 'Bearer $token';
            }
          }
          handler.next(options);
        },
        onError: (error, handler) async {
          final reqOptions = error.requestOptions;
          final alreadyRetried = reqOptions.extra['_retried'] == true;
          if (error.response?.statusCode == 401 &&
              reqOptions.extra['skipAuth'] != true &&
              !alreadyRetried) {
            final refreshed = await _tryRefreshToken();
            if (refreshed) {
              reqOptions.extra['_retried'] = true;
              final token = await _storage.getAccessToken();
              reqOptions.headers['Authorization'] = 'Bearer $token';
              final retryRes = await _dio.fetch(reqOptions);
              handler.resolve(retryRes);
              return;
            } else {
              await _storage.clearTokens();
              _onSessionExpired?.call();
            }
          }
          handler.next(error);
        },
      ),
    );
  }

  late final Dio _dio;
  final SecureStorageService _storage;
  final void Function()? _onSessionExpired;
  Completer<bool>? _refreshCompleter;

  Dio get raw => _dio;

  Future<bool> _tryRefreshToken() async {
    if (_refreshCompleter != null) {
      return _refreshCompleter!.future;
    }
    _refreshCompleter = Completer<bool>();
    try {
      final refreshToken = await _storage.getRefreshToken();
      if (refreshToken == null || refreshToken.isEmpty) {
        _refreshCompleter!.complete(false);
        return false;
      }

      final refreshDio = Dio(
        BaseOptions(
          baseUrl: ApiEndpoints.baseUrl,
          connectTimeout: const Duration(seconds: 12),
          receiveTimeout: const Duration(seconds: 15),
        ),
      );
      final res = await refreshDio.post(
        ApiEndpoints.refresh,
        data: {'refreshToken': refreshToken},
      );
      final data = res.data['data'] as Map<String, dynamic>;
      await _storage.saveTokens(
        accessToken: data['accessToken'] as String,
        refreshToken: data['refreshToken'] as String,
      );
      _refreshCompleter!.complete(true);
      return true;
    } catch (_) {
      _refreshCompleter!.complete(false);
      return false;
    } finally {
      _refreshCompleter = null;
    }
  }

  static ApiException mapError(Object error) {
    if (error is ApiException) return error;
    if (error is DioException) {
      if (error.type == DioExceptionType.connectionTimeout ||
          error.type == DioExceptionType.receiveTimeout ||
          error.type == DioExceptionType.connectionError) {
        return const ApiException(
          message: 'Connection problem. Please check your internet and try again.',
          code: 'NETWORK_ERROR',
        );
      }
      final status = error.response?.statusCode;
      final body = error.response?.data;
      if (body is Map<String, dynamic> && body['error'] is Map<String, dynamic>) {
        final err = body['error'] as Map<String, dynamic>;
        return ApiException(
          message: (err['message'] as String?) ?? 'Request failed',
          statusCode: status,
          code: (err['code'] as String?) ?? 'API_ERROR',
        );
      }
      return ApiException(
        message: 'Server returned an unexpected error (${status ?? 'unknown'}).',
        statusCode: status,
      );
    }
    return ApiException(message: error.toString());
  }
}
