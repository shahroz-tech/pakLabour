import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../authentication/presentation/auth_controller.dart';
import '../../../orders/data/orders_repository.dart';
import '../../../projects/data/marketplace_repository.dart';

final customerHomeDataProvider = FutureProvider.autoDispose((ref) async {
  final market = ref.watch(marketplaceRepositoryProvider);
  final ordersRepo = ref.watch(ordersRepositoryProvider);
  final user = ref.watch(authControllerProvider).user;

  final categoriesFuture = market.fetchCategories();
  final workersFuture = market.fetchRecommendedWorkers(city: user?.city);
  final ordersFuture = ordersRepo.fetchMyOrders();

  return (
    categories: await categoriesFuture,
    workers: await workersFuture,
    orders: await ordersFuture,
  );
});

class CustomerHomeScreen extends ConsumerWidget {
  const CustomerHomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final user = ref.watch(authControllerProvider).user;
    final asyncData = ref.watch(customerHomeDataProvider);

    return Scaffold(
      appBar: AppBar(
        title: Text('${l10n.t('app_name')} — ${user?.fullName ?? ''}'),
        actions: [
          IconButton(
            onPressed: () => context.push('/notifications'),
            icon: const Icon(Icons.notifications_outlined),
            tooltip: 'Notifications',
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(customerHomeDataProvider.future),
        child: asyncData.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, _) => Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: LabourErrorBanner(
              message: err.toString(),
              onRetry: () => ref.invalidate(customerHomeDataProvider),
            ),
          ),
          data: (data) => ListView(
            padding: const EdgeInsets.all(AppSpacing.md),
            children: [
              // Primary Action: Post a Job
              Container(
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(
                  color: AppColors.primaryNavy,
                  borderRadius: BorderRadius.circular(AppSpacing.radiusLg),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Need a Mason, Electrician or Plumber?',
                      style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 6),
                    const Text(
                      'Post your construction job and receive prices with clear milestones.',
                      style: TextStyle(color: Color(0xFFCBD5E1), fontSize: 14),
                    ),
                    const SizedBox(height: 14),
                    ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.accentAmber,
                        foregroundColor: Colors.white,
                      ),
                      onPressed: () => context.push('/customer/post-job'),
                      icon: const Icon(Icons.add_circle_outline),
                      label: Text(l10n.t('post_job')),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // Search Workers shortcut
              InkWell(
                onTap: () => context.go('/customer/find-workers'),
                borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  decoration: BoxDecoration(
                    color: AppColors.surface,
                    border: Border.all(color: AppColors.border),
                    borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
                  ),
                  child: const Row(
                    children: [
                      Icon(Icons.search, color: AppColors.textSecondary),
                      SizedBox(width: 10),
                      Text(
                        'Search Masons, Plumbers, Electricians...',
                        style: TextStyle(color: AppColors.textSecondary, fontSize: 15),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 20),

              // Categories
              const Text('Construction Categories', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
              const SizedBox(height: 10),
              if (data.categories.isEmpty)
                const Text('Categories will appear once configured in the backend.')
              else
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: data.categories.take(8).map((cat) {
                    return ActionChip(
                      avatar: const Icon(Icons.construction, size: 18, color: AppColors.primaryNavy),
                      label: Text(cat.name, style: const TextStyle(fontWeight: FontWeight.w600)),
                      onPressed: () => context.go('/customer/find-workers?search=${Uri.encodeComponent(cat.name)}'),
                    );
                  }).toList(),
                ),
              const SizedBox(height: 22),

              // Active Orders
              if (data.orders.isNotEmpty) ...[
                const Text('Active Projects & Orders', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
                const SizedBox(height: 10),
                ...data.orders.take(3).map((ord) => Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: _OrderPreviewCard(order: ord),
                    )),
                const SizedBox(height: 12),
              ],

              // Recommended Workers
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('Recommended Workers', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
                  TextButton(
                    onPressed: () => context.go('/customer/find-workers'),
                    child: const Text('See All'),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              if (data.workers.isEmpty)
                const LabourEmptyView(
                  title: 'No workers found nearby yet',
                  subtitle: 'Post a job so local workers can send you their prices.',
                )
              else
                ...data.workers.take(5).map((w) => Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: _WorkerCard(worker: w),
                    )),
            ],
          ),
        ),
      ),
    );
  }
}

class _OrderPreviewCard extends StatelessWidget {
  const _OrderPreviewCard({required this.order});
  final OrderModel order;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: ListTile(
        contentPadding: const EdgeInsets.all(14),
        title: Text(order.jobTitle, style: const TextStyle(fontWeight: FontWeight.w700)),
        subtitle: Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Worker: ${order.workerName} · ${CurrencyFormatter.formatPkr(order.agreedAmountPkr)}'),
              const SizedBox(height: 6),
              LabourStatusBadge(status: order.orderStatus),
            ],
          ),
        ),
        trailing: const Icon(Icons.chevron_right),
        onTap: () => context.push('/orders/${order.id}'),
      ),
    );
  }
}

class _WorkerCard extends StatelessWidget {
  const _WorkerCard({required this.worker});
  final WorkerSummary worker;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: InkWell(
        onTap: () => context.push('/workers/${worker.id}'),
        borderRadius: BorderRadius.circular(AppSpacing.radiusLg),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  CircleAvatar(
                    radius: 22,
                    backgroundColor: AppColors.accentAmberLight,
                    child: Text(
                      worker.fullName.isNotEmpty ? worker.fullName[0].toUpperCase() : 'W',
                      style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.primaryNavy),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(worker.fullName, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                        Text(
                          '${worker.city ?? 'Pakistan'} · ${worker.experienceYears} yrs exp',
                          style: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
                        ),
                      ],
                    ),
                  ),
                  if (worker.isVerified) const LabourStatusBadge(status: 'VERIFIED'),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                worker.skills.isNotEmpty ? worker.skills.join(' · ') : (worker.headline ?? 'Construction Specialist'),
                style: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
              ),
              const SizedBox(height: 8),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'Rating: ${worker.averageRating.toStringAsFixed(1)} (${worker.totalReviews}) · ${worker.completedJobsCount} jobs',
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                  ),
                  const Text('View Profile', style: TextStyle(color: AppColors.primaryNavy, fontWeight: FontWeight.w700)),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
