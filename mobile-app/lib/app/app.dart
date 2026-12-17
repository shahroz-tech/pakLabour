import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'localization/app_localizations.dart';
import 'router/app_router.dart';
import 'theme/app_theme.dart';
import '../core/services/push_notification_service.dart';
import '../features/authentication/presentation/auth_controller.dart';
import '../features/chat/data/chat_sync_service.dart';
import '../features/notifications/presentation/widgets/notification_bell.dart';

class PakLabourApp extends ConsumerStatefulWidget {
  const PakLabourApp({super.key});

  @override
  ConsumerState<PakLabourApp> createState() => _PakLabourAppState();
}

class _PakLabourAppState extends ConsumerState<PakLabourApp> {
  String? _pendingFcmToken;
  Map<String, dynamic>? _pendingNotificationTap;

  @override
  void initState() {
    super.initState();
    PushNotificationService.instance.init(
      onToken: (token) {
        _pendingFcmToken = token;
        if (ref.read(authControllerProvider).isAuthenticated) {
          ref.read(authRepositoryProvider).registerFcmToken(token);
        }
      },
      onForegroundMessage: () => ref.invalidate(unreadNotificationCountProvider),
      shouldSuppressOsNotification: (data) {
        final convId = data['conversationId'] as String?;
        final activeConvId = ref.read(activeConversationIdProvider);
        return convId != null && convId.isNotEmpty && convId == activeConvId;
      },
      onNotificationTap: _handleNotificationNavigation,
    );
  }

  void _handleNotificationNavigation(Map<String, dynamic> data) {
    final auth = ref.read(authControllerProvider);
    if (!auth.initialized || !auth.isAuthenticated) {
      _pendingNotificationTap = data;
      return;
    }

    final router = ref.read(appRouterProvider);
    final deepLink = data['deepLink'] as String?;
    final convId = data['conversationId'] as String?;
    final orderId = data['orderId'] as String?;
    final jobId = data['jobId'] as String?;
    final isWorker = auth.user?.isWorkerMode ?? false;

    if (deepLink != null && deepLink.isNotEmpty) {
      if (deepLink.startsWith('/chat/') || deepLink.startsWith('/orders/')) {
        router.push(deepLink);
        return;
      }
      if (deepLink.startsWith('/jobs/')) {
        final id = deepLink.substring('/jobs/'.length);
        if (isWorker) {
          router.go('/worker/find-jobs');
        } else {
          router.push('/customer/jobs/$id/proposals');
        }
        return;
      }
    }

    if (convId != null && convId.isNotEmpty) {
      router.push('/chat/$convId');
    } else if (orderId != null && orderId.isNotEmpty) {
      router.push('/orders/$orderId');
    } else if (jobId != null && jobId.isNotEmpty) {
      if (isWorker) {
        router.go('/worker/find-jobs');
      } else {
        router.push('/customer/jobs/$jobId/proposals');
      }
    } else {
      router.push('/notifications');
    }
  }

  @override
  Widget build(BuildContext context) {
    final locale = ref.watch(localeProvider);
    final router = ref.watch(appRouterProvider);

    // Register the device token & process any cold-start notification deep-link
    // once authentication completes.
    ref.listen(authControllerProvider, (prev, next) {
      final token = _pendingFcmToken;
      if (token != null && next.isAuthenticated && !(prev?.isAuthenticated ?? false)) {
        ref.read(authRepositoryProvider).registerFcmToken(token);
      }
      final pendingTap = _pendingNotificationTap;
      if (pendingTap != null && next.initialized && next.isAuthenticated) {
        _pendingNotificationTap = null;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) _handleNotificationNavigation(pendingTap);
        });
      }
    });

    return MaterialApp.router(
      title: 'Pak-Labour',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      routerConfig: router,
    );
  }
}
