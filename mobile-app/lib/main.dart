import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'app/app.dart';
import 'app/localization/app_localizations.dart';
import 'core/network/providers.dart';
import 'core/services/push_notification_service.dart';
import 'core/storage/local_cache_service.dart';
import 'core/storage/secure_storage_service.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  try {
    await Firebase.initializeApp();
    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);
  } catch (_) {
    // Firebase platform config files not yet added; in-app notifications continue working.
  }

  final cache = LocalCacheService();
  await cache.init();

  final storage = SecureStorageService();
  final savedLang = await storage.getLanguage();

  runApp(
    ProviderScope(
      overrides: [
        localCacheProvider.overrideWithValue(cache),
        secureStorageProvider.overrideWithValue(storage),
        if (savedLang != null && ['en', 'ur'].contains(savedLang))
          localeProvider.overrideWith((ref) => Locale(savedLang)),
      ],
      child: const PakLabourApp(),
    ),
  );
}
