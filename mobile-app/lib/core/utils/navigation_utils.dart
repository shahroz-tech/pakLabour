import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

/// Time window during which a repeated push to the same route is ignored.
/// Prevents stacking the same page several times when a screen is slow and the
/// user taps the button more than once.
const Duration _duplicatePushWindow = Duration(milliseconds: 800);

final Map<String, DateTime> _lastPushAt = <String, DateTime>{};

/// Pushes [location] unless it is already the current route or the same route
/// was pushed within [_duplicatePushWindow]. Returns whether a navigation was
/// triggered.
bool pushOnce(BuildContext context, String location, {Object? extra}) {
  if (_currentLocation(context) == location) return false;

  final now = DateTime.now();
  final last = _lastPushAt[location];
  if (last != null && now.difference(last) < _duplicatePushWindow) {
    return false;
  }
  _lastPushAt[location] = now;
  context.push(location, extra: extra);
  return true;
}

/// Pops the current page when there is something to pop; otherwise replaces the
/// stack with [homeLocation] so a detail screen opened without a history entry
/// still offers a working "back" action.
void popOrHome(BuildContext context, String homeLocation) {
  if (context.canPop()) {
    context.pop();
  } else {
    context.go(homeLocation);
  }
}

String? _currentLocation(BuildContext context) {
  try {
    return GoRouterState.of(context).matchedLocation;
  } catch (_) {
    return null;
  }
}

/// App-bar back button that always works: pops when there is history, otherwise
/// sends the user to [homeLocation] (e.g. when a detail screen was opened from a
/// push notification with no stack behind it).
class AppBackButton extends StatelessWidget {
  const AppBackButton({super.key, required this.homeLocation});

  final String homeLocation;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      icon: const Icon(Icons.arrow_back),
      tooltip: MaterialLocalizations.of(context).backButtonTooltip,
      onPressed: () => popOrHome(context, homeLocation),
    );
  }
}
