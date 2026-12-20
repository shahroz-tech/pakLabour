import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/navigation_utils.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../authentication/presentation/auth_controller.dart';
import '../../../orders/data/orders_repository.dart';
import '../../../projects/data/marketplace_repository.dart';

final customerProjectsProvider = FutureProvider((ref) async {
  ref.watch(authControllerProvider);
  final jobs = await ref.watch(marketplaceRepositoryProvider).fetchMyCustomerJobs();
  final orders = await ref.watch(ordersRepositoryProvider).fetchMyOrders();
  return (jobs: jobs, orders: orders);
});

class CustomerProjectsScreen extends ConsumerWidget {
  const CustomerProjectsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final asyncData = ref.watch(customerProjectsProvider);

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.t('my_projects')),
        actions: [
          TextButton.icon(
            onPressed: () => pushOnce(context, '/customer/post-job'),
            icon: const Icon(Icons.add),
            label: Text(l10n.t('post_job')),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(customerProjectsProvider.future),
        child: asyncData.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, _) => Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: LabourErrorBanner(
              message: err.toString(),
              onRetry: () => ref.invalidate(customerProjectsProvider),
            ),
          ),
          data: (data) => ListView(
            padding: const EdgeInsets.all(AppSpacing.md),
            children: [
              const Text('Active Milestone Orders', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              if (data.orders.isEmpty)
                const Text('No hired orders yet. Accept a worker price on a posted job to start.')
              else
                ...data.orders.map((ord) => Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Card(
                        child: ListTile(
                          contentPadding: const EdgeInsets.all(14),
                          title: Text(ord.jobTitle, style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Padding(
                            padding: const EdgeInsets.only(top: 6),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('Worker: ${ord.workerName} · ${CurrencyFormatter.formatPkr(ord.agreedAmountPkr)}'),
                                const SizedBox(height: 6),
                                LabourStatusBadge(status: ord.orderStatus),
                              ],
                            ),
                          ),
                          trailing: const Icon(Icons.chevron_right),
                          onTap: () => context.push('/orders/${ord.id}'),
                        ),
                      ),
                    )),
              const SizedBox(height: 18),
              const Text('Posted Jobs & Incoming Prices', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              if (data.jobs.isEmpty)
                const LabourEmptyView(
                  title: 'No jobs posted yet',
                  subtitle: 'Tap Post a Job to receive prices from local workers.',
                )
              else
                ...data.jobs.map((job) => Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Card(
                        child: ListTile(
                          contentPadding: const EdgeInsets.all(14),
                          title: Text(job.title, style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Padding(
                            padding: const EdgeInsets.only(top: 6),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('${job.city} · Budget: ${CurrencyFormatter.formatPkr(job.budgetPkr)}'),
                                const SizedBox(height: 4),
                                Text('${job.bidsCount} worker price(s) received'),
                                const SizedBox(height: 6),
                                LabourStatusBadge(status: job.status),
                              ],
                            ),
                          ),
                          trailing: const Icon(Icons.chevron_right),
                          onTap: () => pushOnce(context, '/customer/jobs/${job.id}/proposals'),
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
