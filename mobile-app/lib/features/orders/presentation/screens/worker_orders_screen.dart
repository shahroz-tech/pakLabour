import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/navigation_utils.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../authentication/presentation/auth_controller.dart';
import '../../../orders/data/orders_repository.dart';

final workerOrdersProvider = FutureProvider((ref) {
  ref.watch(authControllerProvider);
  return ref.watch(ordersRepositoryProvider).fetchMyOrders();
});

class WorkerOrdersScreen extends ConsumerWidget {
  const WorkerOrdersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final asyncOrders = ref.watch(workerOrdersProvider);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.t('my_orders'))),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(workerOrdersProvider.future),
        child: asyncOrders.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, _) => Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: LabourErrorBanner(
              message: err.toString(),
              onRetry: () => ref.invalidate(workerOrdersProvider),
            ),
          ),
          data: (orders) => orders.isEmpty
              ? const LabourEmptyView(
                  title: 'No active orders yet',
                  subtitle: 'Find jobs and send your price to get hired.',
                )
              : ListView.separated(
                  padding: const EdgeInsets.all(AppSpacing.md),
                  itemCount: orders.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 10),
                  itemBuilder: (_, idx) {
                    final ord = orders[idx];
                    return Card(
                      child: ListTile(
                        contentPadding: const EdgeInsets.all(14),
                        title: Text(ord.jobTitle, style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Padding(
                          padding: const EdgeInsets.only(top: 6),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('Customer: ${ord.customerName} · ${CurrencyFormatter.formatPkr(ord.agreedAmountPkr)}'),
                              const SizedBox(height: 6),
                              LabourStatusBadge(status: ord.orderStatus),
                            ],
                          ),
                        ),
                        trailing: const Icon(Icons.chevron_right),
                        onTap: () => pushOnce(context, '/orders/${ord.id}'),
                      ),
                    );
                  },
                ),
        ),
      ),
    );
  }
}
