import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

enum WalletAppLaunchStatus {
  openedInstalledApp,
  openedStoreFallback,
  unavailable,
}

class WalletAppInfo {
  const WalletAppInfo({
    required this.providerCode,
    required this.displayName,
    required this.androidPackage,
    required this.playStoreUrl,
    required this.appStoreUrl,
  });

  final String providerCode;
  final String displayName;
  final String androidPackage;
  final String playStoreUrl;
  final String appStoreUrl;
}

/// Launches official JazzCash / Easypaisa mobile apps on Android using
/// documented package-manager launch intents, with store fallback when not
/// installed. Never uses undocumented or guessed payment transfer URLs, and
/// never claims a payment succeeded merely because an external app opened.
class WalletAppLauncher {
  WalletAppLauncher._();

  static const MethodChannel _channel = MethodChannel('pk.paklabour.app/wallet_launcher');

  static const WalletAppInfo jazzCash = WalletAppInfo(
    providerCode: 'JAZZCASH',
    displayName: 'JazzCash',
    androidPackage: 'com.techlogix.mobilinkcustomer',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.techlogix.mobilinkcustomer',
    appStoreUrl: 'https://apps.apple.com/pk/app/jazzcash/id1039402546',
  );

  static const WalletAppInfo easypaisa = WalletAppInfo(
    providerCode: 'EASYPAISA',
    displayName: 'Easypaisa',
    androidPackage: 'pk.com.telenor.phoenix',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=pk.com.telenor.phoenix',
    appStoreUrl: 'https://apps.apple.com/pk/app/easypaisa/id1044225484',
  );

  static WalletAppInfo? forMethod(String method) {
    return switch (method) {
      'JAZZCASH' => jazzCash,
      'EASYPAISA' => easypaisa,
      _ => null,
    };
  }

  static Future<bool> isInstalled(WalletAppInfo app) async {
    if (kIsWeb || !Platform.isAndroid) return false;
    try {
      final result = await _channel.invokeMethod<bool>('isAppInstalled', {
        'packageName': app.androidPackage,
      });
      return result ?? false;
    } catch (_) {
      return false;
    }
  }

  static Future<WalletAppLaunchStatus> openAppOrStore(WalletAppInfo app) async {
    if (!kIsWeb && Platform.isAndroid) {
      try {
        final opened = await _channel.invokeMethod<bool>('openApp', {
          'packageName': app.androidPackage,
        });
        if (opened == true) {
          return WalletAppLaunchStatus.openedInstalledApp;
        }
      } catch (_) {}

      final storeUri = Uri.parse(app.playStoreUrl);
      if (await canLaunchUrl(storeUri)) {
        await launchUrl(storeUri, mode: LaunchMode.externalApplication);
        return WalletAppLaunchStatus.openedStoreFallback;
      }
      return WalletAppLaunchStatus.unavailable;
    }

    if (!kIsWeb && Platform.isIOS) {
      final storeUri = Uri.parse(app.appStoreUrl);
      if (await canLaunchUrl(storeUri)) {
        await launchUrl(storeUri, mode: LaunchMode.externalApplication);
        return WalletAppLaunchStatus.openedStoreFallback;
      }
    }

    return WalletAppLaunchStatus.unavailable;
  }
}

