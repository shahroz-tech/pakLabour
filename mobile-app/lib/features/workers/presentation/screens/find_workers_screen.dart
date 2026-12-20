import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import '../../../../app/localization/app_localizations.dart';
import '../../../../app/theme/app_theme.dart';
import '../../../../core/utils/navigation_utils.dart';
import '../../../../core/constants/pakistani_cities.dart';
import '../../../../core/widgets/labour_widgets.dart';
import '../../../../shared/models/marketplace_models.dart';
import '../../../projects/data/marketplace_repository.dart';

class FindWorkersScreen extends ConsumerStatefulWidget {
  const FindWorkersScreen({super.key, this.initialSearch});
  final String? initialSearch;

  @override
  ConsumerState<FindWorkersScreen> createState() => _FindWorkersScreenState();
}

class _FindWorkersScreenState extends ConsumerState<FindWorkersScreen> {
  final _searchCtrl = TextEditingController();
  String? _city;
  bool _verifiedOnly = false;
  String _sortBy = 'relevance';
  double? _lat;
  double? _lng;
  bool _loading = true;
  String? _error;
  List<WorkerSummary> _workers = [];

  @override
  void initState() {
    super.initState();
    if (widget.initialSearch != null) {
      _searchCtrl.text = widget.initialSearch!;
    }
    _fetch();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _fetch() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await ref.read(marketplaceRepositoryProvider).searchWorkers(
            search: _searchCtrl.text.trim(),
            city: _city,
            verifiedOnly: _verifiedOnly,
            sortBy: _sortBy,
            lat: _lat,
            lng: _lng,
          );
      if (mounted) setState(() => {_workers = list, _loading = false});
    } catch (err) {
      if (mounted) setState(() => {_error = err.toString(), _loading = false});
    }
  }

  Future<void> _useCurrentLocation() async {
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) {
        perm = await Geolocator.requestPermission();
      }
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Location permission denied. You can select your city manually.')),
          );
        }
        return;
      }
      final pos = await Geolocator.getCurrentPosition();
      setState(() {
        _lat = pos.latitude;
        _lng = pos.longitude;
        _sortBy = 'distance';
      });
      await _fetch();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('GPS unavailable. Please choose a city from the filter.')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.t('find_workers'))),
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
                    labelText: 'Search Mason, Electrician, Plumber...',
                    suffixIcon: IconButton(
                      icon: const Icon(Icons.search),
                      onPressed: _fetch,
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      DropdownButton<String?>(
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
                      const SizedBox(width: 8),
                      FilterChip(
                        label: const Text('Verified Only'),
                        selected: _verifiedOnly,
                        onSelected: (v) {
                          setState(() => _verifiedOnly = v);
                          _fetch();
                        },
                      ),
                      const SizedBox(width: 8),
                      ActionChip(
                        avatar: const Icon(Icons.my_location, size: 18),
                        label: const Text('Nearby GPS'),
                        onPressed: _useCurrentLocation,
                      ),
                    ],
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
                    : _workers.isEmpty
                        ? const LabourEmptyView(
                            title: 'No matching workers',
                            subtitle: 'Try another city or post a job so workers can send you prices.',
                          )
                        : ListView.separated(
                            padding: const EdgeInsets.all(AppSpacing.md),
                            itemCount: _workers.length,
                            separatorBuilder: (_, __) => const SizedBox(height: 10),
                            itemBuilder: (_, idx) {
                              final w = _workers[idx];
                              return Card(
                                child: ListTile(
                                  contentPadding: const EdgeInsets.all(14),
                                  title: Row(
                                    children: [
                                      Expanded(
                                        child: Text(w.fullName, style: const TextStyle(fontWeight: FontWeight.w700)),
                                      ),
                                      if (w.isVerified) const LabourStatusBadge(status: 'VERIFIED'),
                                    ],
                                  ),
                                  subtitle: Padding(
                                    padding: const EdgeInsets.only(top: 6),
                                    child: Text(
                                      '${w.city ?? 'Pakistan'} · ${w.experienceYears} yrs exp · Rating ${w.averageRating.toStringAsFixed(1)} (${w.totalReviews})'
                                      '${w.distanceKm != null ? ' · ${w.distanceKm} km away' : ''}',
                                    ),
                                  ),
                                  trailing: const Icon(Icons.chevron_right),
                                  onTap: () => pushOnce(context, '/workers/${w.id}'),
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
