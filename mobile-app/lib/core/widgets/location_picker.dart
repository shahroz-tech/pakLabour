import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geocoding/geocoding.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';
import '../../app/theme/app_theme.dart';
import 'labour_widgets.dart';

/// A confirmed location chosen by the user via GPS, search or a map pin.
class LocationResult {
  const LocationResult({
    required this.latitude,
    required this.longitude,
    this.address,
    this.locality,
    this.city,
    this.province,
    this.country,
  });

  final double latitude;
  final double longitude;
  final String? address;
  final String? locality;
  final String? city;
  final String? province;
  final String? country;

  String get displayText {
    final parts = [address, locality, city]
        .where((p) => p != null && p.trim().isNotEmpty)
        .cast<String>()
        .toList();
    if (parts.isEmpty) {
      return '${latitude.toStringAsFixed(4)}, ${longitude.toStringAsFixed(4)}';
    }
    return parts.join(', ');
  }
}

/// A tappable field that opens the map picker and reports the chosen location.
class LocationPickerField extends StatelessWidget {
  const LocationPickerField({
    super.key,
    this.value,
    required this.onChanged,
    this.label = 'Location',
  });

  final LocationResult? value;
  final ValueChanged<LocationResult> onChanged;
  final String label;

  Future<void> _pick(BuildContext context) async {
    final result = await Navigator.of(context).push<LocationResult>(
      MaterialPageRoute(builder: (_) => LocationPickerMapScreen(initial: value)),
    );
    if (result != null) onChanged(result);
  }

  @override
  Widget build(BuildContext context) {
    final v = value;
    return Card(
      child: ListTile(
        leading: const Icon(Icons.location_on_outlined, color: AppColors.primaryNavy),
        title: Text(v == null ? 'Set $label' : v.displayText),
        subtitle: Text(
          v == null
              ? 'Use GPS, search, or drop a pin on the map'
              : '${v.latitude.toStringAsFixed(5)}, ${v.longitude.toStringAsFixed(5)}',
        ),
        trailing: const Icon(Icons.map_outlined),
        onTap: () => _pick(context),
      ),
    );
  }
}

/// Full-screen OpenStreetMap picker. Lets the user use their GPS position,
/// search for an address, or tap the map to drop/move the pin.
class LocationPickerMapScreen extends StatefulWidget {
  const LocationPickerMapScreen({super.key, this.initial});

  final LocationResult? initial;

  @override
  State<LocationPickerMapScreen> createState() => _LocationPickerMapScreenState();
}

class _LocationPickerMapScreenState extends State<LocationPickerMapScreen> {
  static const _defaultCenter = LatLng(31.5204, 74.3587); // Lahore, Pakistan

  final _mapController = MapController();
  final _searchCtrl = TextEditingController();

  late LatLng _point;
  LocationResult? _resolved;
  bool _busy = false;
  String? _message;

  @override
  void initState() {
    super.initState();
    final initial = widget.initial;
    _point = initial != null ? LatLng(initial.latitude, initial.longitude) : _defaultCenter;
    _resolved = initial;
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _mapController.dispose();
    super.dispose();
  }

  Future<void> _reverseGeocode() async {
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      final marks = await placemarkFromCoordinates(_point.latitude, _point.longitude);
      final m = marks.isNotEmpty ? marks.first : null;
      final address = [
        m?.street,
        m?.subLocality,
      ].where((p) => p != null && p.trim().isNotEmpty).cast<String>().join(', ');
      setState(() {
        _resolved = LocationResult(
          latitude: _point.latitude,
          longitude: _point.longitude,
          address: address.isEmpty ? m?.name : address,
          locality: m?.subLocality ?? m?.locality,
          city: m?.locality ?? m?.subAdministrativeArea,
          province: m?.administrativeArea,
          country: m?.country,
        );
      });
    } catch (_) {
      setState(() {
        _resolved = LocationResult(latitude: _point.latitude, longitude: _point.longitude);
        _message = 'Could not fetch the address, but the map pin is set.';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _useGps() async {
    setState(() => _message = null);
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) {
        perm = await Geolocator.requestPermission();
      }
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        setState(() => _message = 'Location permission denied. Tap the map to set the pin manually.');
        return;
      }
      final pos = await Geolocator.getCurrentPosition();
      _moveTo(LatLng(pos.latitude, pos.longitude));
      await _reverseGeocode();
    } catch (_) {
      setState(() => _message = 'GPS unavailable. Tap the map to set the pin manually.');
    }
  }

  void _moveTo(LatLng target) {
    setState(() => _point = target);
    _mapController.move(target, 15);
  }

  Future<void> _search() async {
    final query = _searchCtrl.text.trim();
    if (query.length < 3) return;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      final results = await locationFromAddress(query);
      if (results.isEmpty) {
        setState(() => _message = 'No place found for "$query". Try a nearby area name.');
        return;
      }
      final first = results.first;
      _moveTo(LatLng(first.latitude, first.longitude));
      await _reverseGeocode();
    } catch (_) {
      setState(() => _message = 'Search failed. Check your connection or tap the map instead.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _confirm() async {
    if (_resolved == null) {
      await _reverseGeocode();
    }
    if (!mounted) return;
    final result = _resolved ?? LocationResult(latitude: _point.latitude, longitude: _point.longitude);
    Navigator.of(context).pop(result);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Choose Location')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: Column(
              children: [
                TextField(
                  controller: _searchCtrl,
                  textInputAction: TextInputAction.search,
                  onSubmitted: (_) => _search(),
                  decoration: InputDecoration(
                    labelText: 'Search area, street or landmark',
                    suffixIcon: IconButton(
                      icon: const Icon(Icons.search),
                      onPressed: _busy ? null : _search,
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  onPressed: _busy ? null : _useGps,
                  icon: const Icon(Icons.my_location),
                  label: const Text('Use My Current Location'),
                ),
              ],
            ),
          ),
          Expanded(
            child: Stack(
              children: [
                FlutterMap(
                  mapController: _mapController,
                  options: MapOptions(
                    initialCenter: _point,
                    initialZoom: 13,
                    onTap: (_, tapped) {
                      setState(() {
                        _point = tapped;
                        _resolved = null;
                      });
                    },
                  ),
                  children: [
                    TileLayer(
                      urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                      userAgentPackageName: 'com.paklabour.app',
                    ),
                    MarkerLayer(
                      markers: [
                        Marker(
                          point: _point,
                          width: 46,
                          height: 46,
                          alignment: Alignment.topCenter,
                          child: const Icon(Icons.location_on, size: 46, color: AppColors.errorRed),
                        ),
                      ],
                    ),
                    const RichAttributionWidget(
                      attributions: [
                        TextSourceAttribution('OpenStreetMap contributors'),
                      ],
                    ),
                  ],
                ),
                Positioned(
                  top: 12,
                  left: 12,
                  right: 12,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
                      boxShadow: const [BoxShadow(color: Color(0x22000000), blurRadius: 6)],
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.place_outlined, size: 18, color: AppColors.primaryNavy),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Tap the map to move the pin',
                            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                          ),
                        ),
                        if (_busy) const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
          if (_message != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(AppSpacing.md, AppSpacing.md, AppSpacing.md, 0),
              child: LabourErrorBanner(message: _message!),
            ),
          Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (_resolved != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text(
                      _resolved!.displayText,
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                    ),
                  ),
                ElevatedButton(
                  onPressed: _busy ? null : _confirm,
                  child: const Text('Confirm This Location'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
