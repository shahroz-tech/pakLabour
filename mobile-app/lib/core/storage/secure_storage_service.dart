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

  Future<void> saveTokens({required String accessToken, required String refreshToken}) async {
    await Future.wait([
      _storage.write(key: _accessTokenKey, value: accessToken),
      _storage.write(key: _refreshTokenKey, value: refreshToken),
    ]);
  }

  Future<String?> getAccessToken() => _storage.read(key: _accessTokenKey);
  Future<String?> getRefreshToken() => _storage.read(key: _refreshTokenKey);

  Future<void> clearTokens() async {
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
