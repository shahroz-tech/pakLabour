import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../localization/app_localizations.dart';
import '../../features/authentication/presentation/auth_controller.dart';
import '../../features/authentication/presentation/screens/forgot_password_screen.dart';
import '../../features/authentication/presentation/screens/login_screen.dart';
import '../../features/authentication/presentation/screens/onboarding_screen.dart';
import '../../features/authentication/presentation/screens/register_screen.dart';
import '../../features/authentication/presentation/screens/splash_screen.dart';
import '../../features/chat/presentation/screens/chat_room_screen.dart';
import '../../features/chat/presentation/screens/conversations_screen.dart';
import '../../features/customer/presentation/screens/customer_home_screen.dart';
import '../../features/earnings/presentation/screens/worker_earnings_screen.dart';
import '../../features/milestones/presentation/screens/order_detail_milestones_screen.dart';
import '../../features/notifications/presentation/screens/notifications_screen.dart';
import '../../features/orders/presentation/screens/worker_orders_screen.dart';
import '../../features/payments/presentation/screens/direct_milestone_payment_screen.dart';
import '../../features/payments/presentation/screens/milestone_checkout_screen.dart';
import '../../features/profile/presentation/screens/profile_settings_screen.dart';
import '../../features/projects/presentation/screens/customer_projects_screen.dart';
import '../../features/projects/presentation/screens/find_jobs_screen.dart';
import '../../features/projects/presentation/screens/post_job_screen.dart';
import '../../features/proposals/presentation/screens/job_proposals_screen.dart';
import '../../features/proposals/presentation/screens/submit_proposal_screen.dart';
import '../../features/reviews/presentation/screens/submit_review_screen.dart';
import '../../features/worker/presentation/screens/job_alerts_screen.dart';
import '../../features/worker/presentation/screens/worker_home_screen.dart';
import '../../features/worker/presentation/screens/worker_payment_methods_screen.dart';
import '../../features/workers/presentation/screens/find_workers_screen.dart';
import '../../features/workers/presentation/screens/worker_profile_screen.dart';
import '../../shared/models/marketplace_models.dart';

final appRouterProvider = Provider<GoRouter>((ref) {
  return GoRouter(
    initialLocation: '/splash',
    redirect: (context, state) {
      // Read (not watch) so the router is created once and is never recreated
      // on auth changes — otherwise it resets to /splash and loops forever.
      final authState = ref.read(authControllerProvider);
      final loc = state.matchedLocation;
      final isPublic = ['/splash', '/onboarding', '/login', '/register', '/forgot-password'].contains(loc);
      if (authState.initialized && !authState.isAuthenticated && !isPublic) {
        return '/onboarding';
      }
      return null;
    },
    routes: [
      GoRoute(path: '/splash', builder: (_, __) => const SplashScreen()),
      GoRoute(path: '/onboarding', builder: (_, __) => const OnboardingScreen()),
      GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
      GoRoute(path: '/register', builder: (_, __) => const RegisterScreen()),
      GoRoute(path: '/forgot-password', builder: (_, __) => const ForgotPasswordScreen()),

      // Customer 5-tab Shell
      ShellRoute(
        builder: (context, state, child) => _CustomerNavShell(location: state.matchedLocation, child: child),
        routes: [
          GoRoute(path: '/customer/home', builder: (_, __) => const CustomerHomeScreen()),
          GoRoute(
            path: '/customer/find-workers',
            builder: (_, state) => FindWorkersScreen(initialSearch: state.uri.queryParameters['search']),
          ),
          GoRoute(path: '/customer/projects', builder: (_, __) => const CustomerProjectsScreen()),
          GoRoute(path: '/customer/messages', builder: (_, __) => const ConversationsScreen()),
          GoRoute(path: '/customer/profile', builder: (_, __) => const ProfileSettingsScreen()),
        ],
      ),

      // Worker 5-tab Shell
      ShellRoute(
        builder: (context, state, child) => _WorkerNavShell(location: state.matchedLocation, child: child),
        routes: [
          GoRoute(path: '/worker/home', builder: (_, __) => const WorkerHomeScreen()),
          GoRoute(path: '/worker/find-jobs', builder: (_, __) => const FindJobsScreen()),
          GoRoute(path: '/worker/orders', builder: (_, __) => const WorkerOrdersScreen()),
          GoRoute(path: '/worker/earnings', builder: (_, __) => const WorkerEarningsScreen()),
          GoRoute(path: '/worker/profile', builder: (_, __) => const ProfileSettingsScreen()),
        ],
      ),

      // Detail & Flow Routes
      GoRoute(path: '/customer/post-job', builder: (_, __) => const PostJobScreen()),
      GoRoute(
        path: '/customer/jobs/:jobId/proposals',
        builder: (_, state) => JobProposalsScreen(jobId: state.pathParameters['jobId']!),
      ),
      GoRoute(
        path: '/workers/:id',
        builder: (_, state) => WorkerProfileScreen(workerId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/worker/jobs/:jobId/propose',
        builder: (_, state) => SubmitProposalScreen(
          jobId: state.pathParameters['jobId']!,
          job: state.extra as JobPosting?,
        ),
      ),
      GoRoute(
        path: '/orders/:orderId',
        builder: (_, state) => OrderDetailMilestonesScreen(orderId: state.pathParameters['orderId']!),
      ),
      GoRoute(
        path: '/orders/:orderId/milestones/:milestoneId/pay',
        builder: (_, state) => DirectMilestonePaymentScreen(
          orderId: state.pathParameters['orderId']!,
          milestoneId: state.pathParameters['milestoneId']!,
        ),
      ),
      GoRoute(
        path: '/orders/:orderId/review',
        builder: (_, state) => SubmitReviewScreen(orderId: state.pathParameters['orderId']!),
      ),
      GoRoute(path: '/messages', builder: (_, __) => const ConversationsScreen()),
      GoRoute(
        path: '/payments/milestone/:milestoneId',
        builder: (_, state) {
          final extra = (state.extra as Map<String, dynamic>?) ?? {};
          return MilestoneCheckoutScreen(
            milestoneId: state.pathParameters['milestoneId']!,
            orderTitle: (extra['orderTitle'] as String?) ?? 'Construction Order',
            milestoneTitle: (extra['milestoneTitle'] as String?) ?? 'Milestone',
            amountPkr: (extra['amountPkr'] as num?)?.toDouble() ?? 0,
          );
        },
      ),
      GoRoute(
        path: '/chat/:conversationId',
        builder: (_, state) => ChatRoomScreen(
          conversationId: state.pathParameters['conversationId']!,
          title: state.extra as String?,
        ),
      ),
      GoRoute(path: '/notifications', builder: (_, __) => const NotificationsScreen()),
      GoRoute(path: '/worker/alerts', builder: (_, __) => const JobAlertsScreen()),
      GoRoute(path: '/worker/payment-methods', builder: (_, __) => const WorkerPaymentMethodsScreen()),
    ],
  );
});

class _CustomerNavShell extends StatelessWidget {
  const _CustomerNavShell({required this.location, required this.child});
  final String location;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    const routes = [
      '/customer/home',
      '/customer/find-workers',
      '/customer/projects',
      '/customer/messages',
      '/customer/profile',
    ];
    final idx = routes.indexWhere((r) => location.startsWith(r));
    return Scaffold(
      body: child,
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: idx < 0 ? 0 : idx,
        onTap: (i) => context.go(routes[i]),
        items: [
          BottomNavigationBarItem(icon: const Icon(Icons.home_outlined), label: l10n.t('home')),
          BottomNavigationBarItem(icon: const Icon(Icons.search), label: l10n.t('find_workers')),
          BottomNavigationBarItem(icon: const Icon(Icons.work_outline), label: l10n.t('my_projects')),
          BottomNavigationBarItem(icon: const Icon(Icons.chat_bubble_outline), label: l10n.t('messages')),
          BottomNavigationBarItem(icon: const Icon(Icons.person_outline), label: l10n.t('profile')),
        ],
      ),
    );
  }
}

class _WorkerNavShell extends StatelessWidget {
  const _WorkerNavShell({required this.location, required this.child});
  final String location;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    const routes = [
      '/worker/home',
      '/worker/find-jobs',
      '/worker/orders',
      '/worker/earnings',
      '/worker/profile',
    ];
    final idx = routes.indexWhere((r) => location.startsWith(r));
    return Scaffold(
      body: child,
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: idx < 0 ? 0 : idx,
        onTap: (i) => context.go(routes[i]),
        items: [
          BottomNavigationBarItem(icon: const Icon(Icons.home_outlined), label: l10n.t('home')),
          BottomNavigationBarItem(icon: const Icon(Icons.search), label: l10n.t('find_jobs')),
          BottomNavigationBarItem(icon: const Icon(Icons.assignment_outlined), label: l10n.t('my_orders')),
          BottomNavigationBarItem(icon: const Icon(Icons.account_balance_wallet_outlined), label: l10n.t('earnings')),
          BottomNavigationBarItem(icon: const Icon(Icons.person_outline), label: l10n.t('profile')),
        ],
      ),
    );
  }
}
