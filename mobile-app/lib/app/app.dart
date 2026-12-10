import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'localization/app_localizations.dart';
import 'router/app_router.dart';
import 'theme/app_theme.dart';
import '../core/services/push_notification_service.dart';
import '../features/authentication/presentation/auth_controller.dart';
import '../features/notifications/presentation/widgets/notification_bell.dart';

class PakLabourApp extends ConsumerStatefulWidget {
  const PakLabourApp({super.key});

  @override
  ConsumerState<PakLabourApp> createState() => _PakLabourAppState();
}

class _PakLabourAppState extends ConsumerState<PakLabourApp> {
  String? _pendingFcmToken;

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
    );
  }

  @override
  Widget build(BuildContext context) {
    final locale = ref.watch(localeProvider);
    final router = ref.watch(appRouterProvider);

    // Register the device token as soon as the user is authenticated.
    ref.listen(authControllerProvider, (prev, next) {
      final token = _pendingFcmToken;
      if (token != null && next.isAuthenticated && !(prev?.isAuthenticated ?? false)) {
        ref.read(authRepositoryProvider).registerFcmToken(token);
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
