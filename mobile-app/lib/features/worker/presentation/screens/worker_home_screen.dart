import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../authentication/presentation/auth_controller.dart';
import '../../../notifications/presentation/widgets/notification_bell.dart';
import '../../../orders/data/orders_repository.dart';
import '../../../projects/data/marketplace_repository.dart';

final workerHomeDataProvider = FutureProvider.autoDispose((ref) async {
  final user = ref.watch(authControllerProvider).user;
  final jobsFuture = ref.watch(marketplaceRepositoryProvider).searchJobs(city: user?.city);
  final ordersFuture = ref.watch(ordersRepositoryProvider).fetchMyOrders();
  final earningsFuture = ref.watch(ordersRepositoryProvider).fetchWorkerEarnings();
  return (
    jobs: await jobsFuture,
    orders: await ordersFuture,
    wallet: (await earningsFuture).wallet,
  );
});

class WorkerHomeScreen extends ConsumerWidget {
  const WorkerHomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final user = ref.watch(authControllerProvider).user;
    final asyncData = ref.watch(workerHomeDataProvider);

    return Scaffold(
      appBar: AppBar(
        title: Text('${l10n.t('app_name')} — ${user?.fullName ?? ''}'),
        actions: [
          IconButton(
            tooltip: 'Messages',
            onPressed: () => context.push('/messages'),
            icon: const Icon(Icons.chat_bubble_outline),
          ),
          const NotificationBellButton(),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(workerHomeDataProvider.future),
        child: asyncData.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, _) => Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: LabourErrorBanner(
              message: err.toString(),
              onRetry: () => ref.invalidate(workerHomeDataProvider),
            ),
          ),
          data: (data) => ListView(
            padding: const EdgeInsets.all(AppSpacing.md),
            children: [
              // Verification Status Banner
              if (user?.workerVerificationStatus != 'VERIFIED')
                Card(
                  color: AppColors.warningSoft,
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Row(
                      children: [
                        const Icon(Icons.badge_outlined, color: AppColors.warningAmber),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            'Verification: ${user?.workerVerificationStatus ?? 'NOT_SUBMITTED'}. Upload your CNIC in Profile to build customer trust.',
                            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              const SizedBox(height: 14),

              // Earnings Summary
              Container(
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(
                  color: AppColors.primaryNavy,
                  borderRadius: BorderRadius.circular(AppSpacing.radiusLg),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Available to Withdraw', style: TextStyle(color: Color(0xFFCBD5E1), fontSize: 13)),
                    const SizedBox(height: 4),
                    Text(
                      CurrencyFormatter.formatPkr(data.wallet.availableBalancePkr),
                      style: const TextStyle(color: Colors.white, fontSize: 26, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Pending Milestone Work: ${CurrencyFormatter.formatPkr(data.wallet.pendingEarningsPkr)}',
                      style: const TextStyle(color: Color(0xFFCBD5E1), fontSize: 13),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),

              // Primary Action Buttons
              Row(
                children: [
                  Expanded(
                    child: ElevatedButton.icon(
                      onPressed: () => context.go('/worker/find-jobs'),
                      icon: const Icon(Icons.search),
                      label: Text(l10n.t('find_jobs')),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () => context.go('/worker/orders'),
                      icon: const Icon(Icons.assignment_outlined),
                      label: Text(l10n.t('my_orders')),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 20),

              const Text('Available Jobs Near You', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
              const SizedBox(height: 10),
              if (data.jobs.isEmpty)
                const LabourEmptyView(
                  title: 'No open jobs right now',
                  subtitle: 'Check Find Jobs to search across other cities.',
                )
              else
                ...data.jobs.take(6).map((job) => Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Card(
                        child: ListTile(
                          contentPadding: const EdgeInsets.all(14),
                          title: Text(job.title, style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Padding(
                            padding: const EdgeInsets.only(top: 6),
                            child: Text(
                              '${job.city} · ${job.categoryName} · Budget ${CurrencyFormatter.formatPkr(job.budgetPkr)}',
                            ),
                          ),
                          trailing: ElevatedButton(
                            style: ElevatedButton.styleFrom(minimumSize: const Size(110, 44)),
                            onPressed: () => context.push('/worker/jobs/${job.id}/propose', extra: job),
                            child: Text(l10n.t('send_your_price')),
                          ),
                        ),
                      ),
                    )),
            ],
          ),
        ),
      ),
    );
  }
}
