import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class SecureStorageService {
  SecureStorageService({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;

  static const _accessTokenKey = 'pl_access_token';
  static const _refreshTokenKey = 'pl_refresh_token';
  static const _languageKey = 'pl_language';
  static const _chatDbKey = 'pl_chat_hive_aes_key';

  // In-memory cache of the auth tokens. Reading from platform SecureStorage
  // (Android Keystore / iOS Keychain) on every HTTP request is slow, so we read
  // once and keep the values here, updating them on save/clear.
  String? _cachedAccessToken;
  String? _cachedRefreshToken;

  Future<void> saveTokens({required String accessToken, required String refreshToken}) async {
    _cachedAccessToken = accessToken;
    _cachedRefreshToken = refreshToken;
    await Future.wait([
      _storage.write(key: _accessTokenKey, value: accessToken),
      _storage.write(key: _refreshTokenKey, value: refreshToken),
    ]);
  }

  Future<String?> getAccessToken() async {
    if (_cachedAccessToken != null) return _cachedAccessToken;
    final token = await _storage.read(key: _accessTokenKey);
    _cachedAccessToken = token;
    return token;
  }

  Future<String?> getRefreshToken() async {
    if (_cachedRefreshToken != null) return _cachedRefreshToken;
    final token = await _storage.read(key: _refreshTokenKey);
    _cachedRefreshToken = token;
    return token;
  }

  Future<void> clearTokens() async {
    _cachedAccessToken = null;
    _cachedRefreshToken = null;
    await Future.wait([
      _storage.delete(key: _accessTokenKey),
      _storage.delete(key: _refreshTokenKey),
    ]);
  }

  Future<void> saveLanguage(String code) => _storage.write(key: _languageKey, value: code);
  Future<String?> getLanguage() => _storage.read(key: _languageKey);

  /// Returns a persistent 256-bit AES key stored in platform SecureStorage
  /// (Android Keystore / iOS Keychain) for encrypting local chat caches.
  Future<Uint8List> getOrCreateChatEncryptionKey() async {
    final existing = await _storage.read(key: _chatDbKey);
    if (existing != null && existing.isNotEmpty) {
      try {
        final decoded = base64Decode(existing);
        if (decoded.length == 32) return decoded;
      } catch (_) {}
    }
    final rng = Random.secure();
    final key = Uint8List.fromList(List<int>.generate(32, (_) => rng.nextInt(256)));
    await _storage.write(key: _chatDbKey, value: base64Encode(key));
    return key;
  }
}
