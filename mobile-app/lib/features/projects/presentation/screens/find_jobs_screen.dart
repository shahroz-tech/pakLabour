import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/constants/pakistani_cities.dart';
import '../../../../core/utils/navigation_utils.dart';
import '../../../../core/utils/currency_formatter.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../projects/data/marketplace_repository.dart';

class FindJobsScreen extends ConsumerStatefulWidget {
  const FindJobsScreen({super.key});

  @override
  ConsumerState<FindJobsScreen> createState() => _FindJobsScreenState();
}

class _FindJobsScreenState extends ConsumerState<FindJobsScreen> {
  final _searchCtrl = TextEditingController();
  String? _city;
  bool _loading = true;
  String? _error;
  List<JobPosting> _jobs = [];

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _fetch() async {
    setState(() => {_loading = true, _error = null});
    try {
      final list = await ref
          .read(marketplaceRepositoryProvider)
          .searchJobs(search: _searchCtrl.text.trim(), city: _city);
      if (mounted) setState(() => {_jobs = list, _loading = false});
    } catch (err) {
      if (mounted) setState(() => {_error = err.toString(), _loading = false});
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.t('find_jobs'))),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: Column(
              children: [
                TextField(
                  controller: _searchCtrl,
                  onSubmitted: (_) => _fetch(),
                  decoration: InputDecoration(
                    labelText: 'Search work (e.g. wiring, plaster, tile)...',
                    suffixIcon: IconButton(icon: const Icon(Icons.search), onPressed: _fetch),
                  ),
                ),
                const SizedBox(height: 8),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: DropdownButton<String?>(
                    value: _city,
                    hint: const Text('All Cities'),
                    items: [
                      const DropdownMenuItem(value: null, child: Text('All Cities')),
                      ...PakistaniCities.majorCities
                          .map((c) => DropdownMenuItem(value: c, child: Text(c))),
                    ],
                    onChanged: (v) {
                      setState(() => _city = v);
                      _fetch();
                    },
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? Padding(
                        padding: const EdgeInsets.all(AppSpacing.md),
                        child: LabourErrorBanner(message: _error!, onRetry: _fetch),
                      )
                    : _jobs.isEmpty
                        ? const LabourEmptyView(
                            title: 'No open jobs found',
                            subtitle: 'Try clearing filters or selecting another city.',
                          )
                        : ListView.separated(
                            padding: const EdgeInsets.all(AppSpacing.md),
                            itemCount: _jobs.length,
                            separatorBuilder: (_, __) => const SizedBox(height: 10),
                            itemBuilder: (_, idx) {
                              final job = _jobs[idx];
                              return Card(
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(job.title,
                                          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                                      const SizedBox(height: 4),
                                      Text('${job.categoryName} · ${job.city} ${job.area ?? ''}'),
                                      const SizedBox(height: 6),
                                      Text(job.description, maxLines: 2, overflow: TextOverflow.ellipsis),
                                      const SizedBox(height: 10),
                                      Row(
                                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                        children: [
                                          Text(
                                            CurrencyFormatter.formatPkr(job.budgetPkr),
                                            style: const TextStyle(
                                              fontSize: 16,
                                              fontWeight: FontWeight.w800,
                                              color: AppColors.primaryNavy,
                                            ),
                                          ),
                                          ElevatedButton(
                                            style: ElevatedButton.styleFrom(minimumSize: const Size(140, 46)),
                                            onPressed: () => pushOnce(context, '/worker/jobs/${job.id}/propose', extra: job),
                                            child: Text(l10n.t('send_your_price')),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
          ),
        ],
      ),
    );
  }
}
