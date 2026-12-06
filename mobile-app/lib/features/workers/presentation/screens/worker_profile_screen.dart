import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../projects/data/marketplace_repository.dart';

final workerDetailProvider = FutureProvider.autoDispose.family<WorkerSummary, String>((ref, id) {
  return ref.watch(marketplaceRepositoryProvider).fetchWorkerDetail(id);
});

class WorkerProfileScreen extends ConsumerWidget {
  const WorkerProfileScreen({super.key, required this.workerId});
  final String workerId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asyncWorker = ref.watch(workerDetailProvider(workerId));

    return Scaffold(
      appBar: AppBar(title: const Text('Worker Profile')),
      body: asyncWorker.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, _) => Padding(
          padding: const EdgeInsets.all(AppSpacing.md),
          child: LabourErrorBanner(
            message: err.toString(),
            onRetry: () => ref.invalidate(workerDetailProvider(workerId)),
          ),
        ),
        data: (w) => ListView(
          padding: const EdgeInsets.all(AppSpacing.md),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        CircleAvatar(
                          radius: 28,
                          backgroundColor: AppColors.accentAmberLight,
                          child: Text(
                            w.fullName.isNotEmpty ? w.fullName[0].toUpperCase() : 'W',
                            style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
                          ),
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(w.fullName, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
                              Text(w.headline ?? 'Construction Specialist',
                                  style: const TextStyle(color: AppColors.textSecondary)),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        LabourStatusBadge(status: w.verificationStatus),
                        LabourStatusBadge(status: w.availability),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Text('City: ${w.city ?? 'Pakistan'} · Experience: ${w.experienceYears} years'),
                    Text('Completed Orders: ${w.completedJobsCount} · Rating: ${w.averageRating.toStringAsFixed(1)} (${w.totalReviews} reviews)'),
                    if (w.hourlyRatePkr != null)
                      Text('Expected Rate: ${CurrencyFormatter.formatPkr(w.hourlyRatePkr!)} / day'),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),
            if (w.bio != null && w.bio!.isNotEmpty) ...[
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('About Worker', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 6),
                      Text(w.bio!, style: const TextStyle(fontSize: 14, height: 1.4)),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 14),
            ],
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Skills', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: w.skills.map((s) => Chip(label: Text(s))).toList(),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 20),
            ElevatedButton.icon(
              onPressed: () => context.push('/customer/post-job'),
              icon: const Icon(Icons.work_outline),
              label: const Text('Post a Job & Invite Worker'),
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: () => context.go('/customer/messages'),
              icon: const Icon(Icons.chat_bubble_outline),
              label: const Text('Contact Worker'),
            ),
          ],
        ),
      ),
    );
  }
}
