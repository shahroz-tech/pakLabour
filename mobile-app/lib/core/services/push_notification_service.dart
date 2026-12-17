import 'dart:convert';
import 'dart:io';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

/// Top-level background handler required by Firebase Messaging when the app is
/// in background or terminated state.
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  try {
    await Firebase.initializeApp();
  } catch (_) {
    // Firebase platform config not present yet.
  }
}

/// Manages Firebase Cloud Messaging (background/terminated/foreground), Android
/// notification channels, local OS notifications in foreground, and deep-link
/// routing when a user taps any notification.
class PushNotificationService {
  PushNotificationService._();
  static final PushNotificationService instance = PushNotificationService._();

  static const String messagesChannelId = 'paklabour_messages';
  static const String ordersChannelId = 'paklabour_orders';
  static const String jobsChannelId = 'paklabour_jobs';

  final FlutterLocalNotificationsPlugin _localNotifications = FlutterLocalNotificationsPlugin();
  bool _available = false;
  bool _initialized = false;
  String? _currentToken;

  bool get available => _available;
  String? get currentToken => _currentToken;

  Future<void> _initLocalNotifications({
    required ValueChanged<Map<String, dynamic>> onTap,
  }) async {
    const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
    const darwinInit = DarwinInitializationSettings(
      requestAlertPermission: true,
      requestBadgePermission: true,
      requestSoundPermission: true,
    );
    const settings = InitializationSettings(android: androidInit, iOS: darwinInit);

    await _localNotifications.initialize(
      settings: settings,
      onDidReceiveNotificationResponse: (NotificationResponse resp) {
        final payload = resp.payload;
        if (payload == null || payload.isEmpty) return;
        try {
          final decoded = jsonDecode(payload);
          if (decoded is Map<String, dynamic>) {
            onTap(decoded);
          }
        } catch (_) {}
      },
    );

    if (!kIsWeb && Platform.isAndroid) {
      final androidPlugin =
          _localNotifications.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
      if (androidPlugin != null) {
        await androidPlugin.createNotificationChannel(
          const AndroidNotificationChannel(
            messagesChannelId,
            'Messages',
            description: 'Chat and voice message alerts',
            importance: Importance.high,
          ),
        );
        await androidPlugin.createNotificationChannel(
          const AndroidNotificationChannel(
            ordersChannelId,
            'Orders & Payments',
            description: 'Milestone updates, bids, and direct payment alerts',
            importance: Importance.high,
          ),
        );
        await androidPlugin.createNotificationChannel(
          const AndroidNotificationChannel(
            jobsChannelId,
            'Job Alerts',
            description: 'Nearby construction job notifications',
            importance: Importance.defaultImportance,
          ),
        );
        await androidPlugin.requestNotificationsPermission();
      }
    }
  }

  String _channelForType(String? type) {
    if (type == 'NEW_MESSAGE' || type == 'NEW_VOICE_MESSAGE') return messagesChannelId;
    if (type == 'NEW_JOB_NEARBY') return jobsChannelId;
    return ordersChannelId;
  }

  Future<void> _showForegroundOsNotification(RemoteMessage message) async {
    final data = Map<String, dynamic>.from(message.data);
    final type = data['type'] as String?;
    final channelId = _channelForType(type);
    final title = message.notification?.title ?? 'Pak-Labour';
    final body = message.notification?.body ?? 'You have a new notification.';

    final channelName = switch (channelId) {
      messagesChannelId => 'Messages',
      jobsChannelId => 'Job Alerts',
      _ => 'Orders & Payments',
    };

    final details = NotificationDetails(
      android: AndroidNotificationDetails(
        channelId,
        channelName,
        importance: channelId == jobsChannelId ? Importance.defaultImportance : Importance.high,
        priority: Priority.high,
        icon: '@mipmap/ic_launcher',
      ),
      iOS: const DarwinNotificationDetails(
        presentAlert: true,
        presentBadge: true,
        presentSound: true,
      ),
    );

    final notifId = (data['notificationId']?.hashCode ?? message.messageId?.hashCode ?? DateTime.now().millisecondsSinceEpoch) &
        0x7fffffff;

    await _localNotifications.show(
      id: notifId,
      title: title,
      body: body,
      notificationDetails: details,
      payload: jsonEncode(data),
    );
  }

  Future<void> init({
    required ValueChanged<String> onToken,
    VoidCallback? onForegroundMessage,
    bool Function(Map<String, dynamic> data)? shouldSuppressOsNotification,
    ValueChanged<Map<String, dynamic>>? onNotificationTap,
  }) async {
    if (_initialized) return;
    _initialized = true;

    try {
      await _initLocalNotifications(onTap: onNotificationTap ?? (_) {});
    } catch (err) {
      debugPrint('Local notifications init warning: $err');
    }

    try {
      await Firebase.initializeApp();
      final messaging = FirebaseMessaging.instance;
      final settings = await messaging.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );
      if (settings.authorizationStatus == AuthorizationStatus.denied) return;

      await messaging.setForegroundNotificationPresentationOptions(
        alert: true,
        badge: true,
        sound: true,
      );

      final token = await messaging.getToken();
      if (token != null && token.isNotEmpty) {
        _currentToken = token;
        onToken(token);
      }
      messaging.onTokenRefresh.listen((nextToken) {
        _currentToken = nextToken;
        onToken(nextToken);
      });

      FirebaseMessaging.onMessage.listen((RemoteMessage message) async {
        onForegroundMessage?.call();
        final data = Map<String, dynamic>.from(message.data);
        final suppress = shouldSuppressOsNotification?.call(data) ?? false;
        if (!suppress) {
          await _showForegroundOsNotification(message);
        }
      });

      FirebaseMessaging.onMessageOpenedApp.listen((RemoteMessage message) {
        if (onNotificationTap != null) {
          onNotificationTap(Map<String, dynamic>.from(message.data));
        }
      });

      final initialMsg = await messaging.getInitialMessage();
      if (initialMsg != null && onNotificationTap != null) {
        Future.microtask(() => onNotificationTap(Map<String, dynamic>.from(initialMsg.data)));
      }

      _available = true;
    } catch (err) {
      debugPrint('FCM not configured on this device; OS push disabled. $err');
    }
  }
}
