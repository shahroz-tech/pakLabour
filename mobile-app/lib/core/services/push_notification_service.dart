import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

/// Best-effort Firebase Cloud Messaging wiring.
///
/// Push is optional: when Firebase is not configured on the device (no
/// `google-services.json` / `GoogleService-Info.plist` or `firebase_options.dart`)
/// this silently no-ops. The backend still stores every notification in
/// PostgreSQL, so the in-app notification list and unread badge keep working.
class PushNotificationService {
  PushNotificationService._();
  static final PushNotificationService instance = PushNotificationService._();

  bool _available = false;
  bool get available => _available;

  /// Initialises FCM, requests permission and reports the device token via
  /// [onToken]. [onForegroundMessage] fires when a push arrives while the app
  /// is in the foreground (used to refresh the unread badge).
  Future<void> init({
    required ValueChanged<String> onToken,
    VoidCallback? onForegroundMessage,
  }) async {
    try {
      await Firebase.initializeApp();
      final messaging = FirebaseMessaging.instance;
      final settings = await messaging.requestPermission();
      if (settings.authorizationStatus == AuthorizationStatus.denied) return;

      final token = await messaging.getToken();
      if (token != null && token.isNotEmpty) onToken(token);
      messaging.onTokenRefresh.listen(onToken);
      FirebaseMessaging.onMessage.listen((_) => onForegroundMessage?.call());
      _available = true;
    } catch (err) {
      debugPrint('FCM not configured on this device; push notifications disabled. $err');
    }
  }
}
