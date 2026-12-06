import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../orders/data/orders_repository.dart';

final jobProposalsProvider = FutureProvider.autoDispose.family<List<ProposalModel>, String>((ref, jobId) {
  return ref.watch(ordersRepositoryProvider).fetchJobProposals(jobId);
});

class JobProposalsScreen extends ConsumerStatefulWidget {
  const JobProposalsScreen({super.key, required this.jobId});
  final String jobId;

  @override
  ConsumerState<JobProposalsScreen> createState() => _JobProposalsScreenState();
}

class _JobProposalsScreenState extends ConsumerState<JobProposalsScreen> {
  bool _busy = false;
  String? _error;

  Future<void> _accept(ProposalModel bid) async {
    final confirmed = await showLabourConfirmDialog(
      context: context,
      title: 'Hire ${bid.workerName}?',
      explanation:
          'Total agreed price: ${CurrencyFormatter.formatPkr(bid.proposedAmountPkr)} across ${bid.milestones.isEmpty ? 1 : bid.milestones.length} milestone(s). After hiring, you will fund Milestone 1 to start work.',
      confirmLabel: 'Accept & Hire',
    );
    if (!confirmed) return;

    setState(() => {_busy = true, _error = null});
    try {
      final order = await ref.read(ordersRepositoryProvider).acceptProposal(bid.id);
      if (!mounted) return;
      context.go('/orders/${order.id}');
    } catch (err) {
      if (mounted) setState(() => {_error = err.toString(), _busy = false});
    }
  }

  @override
  Widget build(BuildContext context) {
    final asyncBids = ref.watch(jobProposalsProvider(widget.jobId));

    return Scaffold(
      appBar: AppBar(title: const Text('Compare Worker Prices')),
      body: asyncBids.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, _) => Padding(
          padding: const EdgeInsets.all(AppSpacing.md),
          child: LabourErrorBanner(
            message: err.toString(),
            onRetry: () => ref.invalidate(jobProposalsProvider(widget.jobId)),
          ),
        ),
        data: (bids) => Column(
          children: [
            if (_error != null)
              Padding(
                padding: const EdgeInsets.all(AppSpacing.md),
                child: LabourErrorBanner(message: _error!),
              ),
            Expanded(
              child: bids.isEmpty
                  ? const LabourEmptyView(
                      title: 'No worker prices yet',
                      subtitle: 'Workers near your site will send their price and milestone plan soon.',
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.all(AppSpacing.md),
                      itemCount: bids.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 12),
                      itemBuilder: (_, idx) {
                        final bid = bids[idx];
                        return Card(
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(bid.workerName,
                                          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
                                    ),
                                    if (bid.workerVerified) const LabourStatusBadge(status: 'VERIFIED'),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  'Price: ${CurrencyFormatter.formatPkr(bid.proposedAmountPkr)} · ${bid.estimatedDurationDays} days · Rating ${bid.workerRating.toStringAsFixed(1)}',
                                  style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: AppColors.primaryNavy),
                                ),
                                if (bid.message != null && bid.message!.isNotEmpty) ...[
                                  const SizedBox(height: 8),
                                  Text(bid.message!, style: const TextStyle(fontSize: 14)),
                                ],
                                if (bid.milestones.isNotEmpty) ...[
                                  const SizedBox(height: 10),
                                  const Text('Proposed Milestones:', style: TextStyle(fontWeight: FontWeight.w700)),
                                  const SizedBox(height: 4),
                                  ...bid.milestones.asMap().entries.map((entry) => Padding(
                                        padding: const EdgeInsets.symmetric(vertical: 2),
                                        child: Row(
                                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                          children: [
                                            Expanded(child: Text('${entry.key + 1}. ${entry.value.title}')),
                                            Text(CurrencyFormatter.formatPkr(entry.value.amountPkr),
                                                style: const TextStyle(fontWeight: FontWeight.w600)),
                                          ],
                                        ),
                                      )),
                                ],
                                const SizedBox(height: 12),
                                if (bid.status == 'PENDING')
                                  ElevatedButton(
                                    onPressed: _busy ? null : () => _accept(bid),
                                    child: Text(_busy ? 'Creating Order...' : 'Accept & Hire Worker'),
                                  )
                                else
                                  LabourStatusBadge(status: bid.status),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
