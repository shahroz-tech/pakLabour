import 'dart:io';
import 'package:dio/dio.dart';
import '../../../core/constants/api_endpoints.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/storage/secure_storage_service.dart';
import '../../../shared/models/marketplace_models.dart';

class AuthRepository {
  AuthRepository({required DioClient dioClient, required SecureStorageService storage})
      : _dio = dioClient.raw,
        _storage = storage;

  final Dio _dio;
  final SecureStorageService _storage;

  Future<AppUser> register({
    required String fullName,
    required String email,
    required String phone,
    required String password,
    required String accountType,
    String? city,
    String? area,
    String preferredLanguage = 'en',
  }) async {
    try {
      final res = await _dio.post(
        ApiEndpoints.register,
        data: {
          'fullName': fullName,
          'email': email,
          'phone': phone,
          'password': password,
          'accountType': accountType,
          if (city != null && city.isNotEmpty) 'city': city,
          if (area != null && area.isNotEmpty) 'area': area,
          'preferredLanguage': preferredLanguage,
        },
        options: Options(extra: {'skipAuth': true}),
      );
      final data = res.data['data'] as Map<String, dynamic>;
      await _storage.saveTokens(
        accessToken: data['accessToken'] as String,
        refreshToken: data['refreshToken'] as String,
      );
      return AppUser.fromJson(data['user'] as Map<String, dynamic>);
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<AppUser> login({required String identifier, required String password}) async {
    try {
      final res = await _dio.post(
        ApiEndpoints.login,
        data: {'identifier': identifier, 'password': password},
        options: Options(extra: {'skipAuth': true}),
      );
      final data = res.data['data'] as Map<String, dynamic>;
      await _storage.saveTokens(
        accessToken: data['accessToken'] as String,
        refreshToken: data['refreshToken'] as String,
      );
      return AppUser.fromJson(data['user'] as Map<String, dynamic>);
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<AppUser?> restoreSession() async {
    final token = await _storage.getAccessToken();
    if (token == null || token.isEmpty) return null;
    try {
      final res = await _dio.get(ApiEndpoints.me);
      return AppUser.fromJson(res.data['data'] as Map<String, dynamic>);
    } catch (_) {
      return null;
    }
  }

  Future<String> switchRole(String targetRole) async {
    try {
      final res = await _dio.post(ApiEndpoints.switchRole, data: {'targetRole': targetRole});
      final data = res.data['data'] as Map<String, dynamic>;
      final newToken = data['accessToken'] as String;
      final refresh = await _storage.getRefreshToken() ?? '';
      await _storage.saveTokens(accessToken: newToken, refreshToken: refresh);
      return data['activeRole'] as String;
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> updateProfile({
    String? fullName,
    String? city,
    String? area,
    String? preferredLanguage,
    String? avatarUrl,
  }) async {
    try {
      await _dio.patch(ApiEndpoints.me, data: {
        if (fullName != null) 'fullName': fullName,
        if (city != null) 'city': city,
        if (area != null) 'address': area,
        if (preferredLanguage != null) 'preferredLanguage': preferredLanguage,
        if (avatarUrl != null) 'avatarUrl': avatarUrl,
      });
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  /// Stores this device's FCM token so the backend can deliver push alerts.
  Future<void> registerFcmToken(String token) async {
    try {
      final platform = Platform.isIOS ? 'IOS' : 'ANDROID';
      await _dio.post(ApiEndpoints.notificationDeviceToken, data: {
        'token': token,
        'platform': platform,
        'deviceName': Platform.operatingSystem,
      });
    } catch (_) {
      // Push registration is best-effort; in-app notifications still work.
    }
  }

  Future<void> unregisterFcmToken(String token) async {
    try {
      await _dio.delete(ApiEndpoints.notificationDeviceToken, data: {'token': token});
    } catch (_) {}
  }

  Future<void> requestPasswordReset(String email) async {
    try {
      await _dio.post(
        ApiEndpoints.forgotPassword,
        data: {'email': email},
        options: Options(extra: {'skipAuth': true}),
      );
    } catch (err) {
      throw DioClient.mapError(err);
    }
  }

  Future<void> logout() async {
    try {
      await _dio.post(ApiEndpoints.logout);
    } catch (_) {
      // Clear local tokens regardless of network state
    } finally {
      await _storage.clearTokens();
    }
  }

  Future<void> deleteAccount() async {
    try {
      await _dio.delete(ApiEndpoints.deleteAccount);
    } catch (err) {
      throw DioClient.mapError(err);
    } finally {
      await _storage.clearTokens();
    }
  }
}
