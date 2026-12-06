import 'dart:convert';
import 'package:hive_flutter/hive_flutter.dart';

/// Lightweight offline cache for non-financial reference data (categories, skills, drafts).
/// Financial/payment states must NEVER be served from stale cache.
class LocalCacheService {
  static const String _boxName = 'pak_labour_cache';

  Future<void> init() async {
    await Hive.initFlutter();
    await Hive.openBox<String>(_boxName);
  }

  Box<String> get _box => Hive.box<String>(_boxName);

  Future<void> writeJson(String key, Object value) async {
    await _box.put(key, jsonEncode(value));
  }

  T? readJson<T>(String key, T Function(dynamic decoded) parser) {
    final raw = _box.get(key);
    if (raw == null) return null;
    try {
      return parser(jsonDecode(raw));
    } catch (_) {
      return null;
    }
  }
}
