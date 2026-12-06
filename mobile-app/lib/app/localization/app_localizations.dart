import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

final localeProvider = StateProvider<Locale>((ref) => const Locale('en'));

class AppLocalizations {
  AppLocalizations(this.locale);

  final Locale locale;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations) ??
        AppLocalizations(const Locale('en'));
  }

  static const LocalizationsDelegate<AppLocalizations> delegate = _AppLocalizationsDelegate();

  // Prepared for future Punjabi ('pa') support alongside 'en' and 'ur' (RTL).
  static const List<Locale> supportedLocales = [
    Locale('en'),
    Locale('ur'),
  ];

  bool get isUrdu => locale.languageCode == 'ur';

  String t(String key) {
    final map = isUrdu ? _ur : _en;
    return map[key] ?? _en[key] ?? key;
  }

  static const Map<String, String> _en = {
    'app_name': 'Pak-Labour',
    'tagline': 'Trusted Construction Workers & Contractors Across Pakistan',
    'get_started': 'Get Started',
    'sign_in': 'Sign In',
    'create_account': 'Create Account',
    'need_work': 'I need construction work done (Customer)',
    'provide_work': 'I provide construction services (Worker)',
    'full_name': 'Full Name',
    'email': 'Email Address',
    'phone': 'Mobile Number (03XXXXXXXXX)',
    'password': 'Password',
    'city': 'City',
    'area': 'Area / Neighbourhood',
    'forgot_password': 'Forgot Password?',
    'home': 'Home',
    'find_workers': 'Find Workers',
    'find_jobs': 'Find Jobs',
    'my_projects': 'My Projects',
    'my_orders': 'My Orders',
    'messages': 'Messages',
    'earnings': 'Earnings',
    'profile': 'Profile',
    'post_job': 'Post a Job',
    'send_your_price': 'Send Your Price',
    'approve_completed_work': 'Approve Completed Work',
    'request_changes': 'Request Changes',
    'withdraw_money': 'Withdraw Money',
    'fund_milestone': 'Fund Milestone',
    'start_work': 'Start Work',
    'submit_work': 'Submit Completed Work',
    'raise_dispute': 'Report a Problem',
    'verified': 'Verified',
    'not_verified': 'Not Verified',
    'awaiting_funding': 'Awaiting Funding',
    'funded': 'Funded',
    'in_progress': 'In Progress',
    'submitted': 'Waiting for Approval',
    'payment_released': 'Payment Released',
    'easypaisa': 'Easypaisa',
    'jazzcash': 'JazzCash',
    'language': 'Language',
    'english': 'English',
    'urdu': 'اردو (Urdu)',
    'logout': 'Log Out',
    'switch_to_worker': 'Switch to Worker Mode',
    'switch_to_customer': 'Switch to Customer Mode',
    'retry': 'Try Again',
    'cancel': 'Cancel',
    'confirm': 'Confirm',
    'next': 'Next',
    'back': 'Back',
    'save': 'Save',
    'no_internet': 'Connection problem. Please check your mobile data or Wi-Fi and try again.',
  };

  // Simple everyday Urdu wording suited for Pakistani workers and homeowners.
  static const Map<String, String> _ur = {
    'app_name': 'پاک لیبر',
    'tagline': 'پاکستان بھر میں قابلِ اعتماد مزدور اور مستری',
    'get_started': 'شروع کریں',
    'sign_in': 'لاگ ان کریں',
    'create_account': 'نیا اکاؤنٹ بنائیں',
    'need_work': 'مجھے تعمیراتی کام کروانا ہے (کسٹمر)',
    'provide_work': 'میں تعمیراتی کام کرتا ہوں (ورکر)',
    'full_name': 'پورا نام',
    'email': 'ای میل',
    'phone': 'موبائل نمبر (03XXXXXXXXX)',
    'password': 'پاس ورڈ',
    'city': 'شہر',
    'area': 'علاقہ / محلہ',
    'forgot_password': 'پاس ورڈ بھول گئے؟',
    'home': 'ہوم',
    'find_workers': 'مزدور تلاش کریں',
    'find_jobs': 'کام تلاش کریں',
    'my_projects': 'میرے کام',
    'my_orders': 'میرے آرڈر',
    'messages': 'پیغامات',
    'earnings': 'کمائی',
    'profile': 'پروفائل',
    'post_job': 'کام پوسٹ کریں',
    'send_your_price': 'اپنا ریٹ بھیجیں',
    'approve_completed_work': 'مکمل کام منظور کریں',
    'request_changes': 'تبدیلی کی درخواست کریں',
    'withdraw_money': 'پیسے نکالیں',
    'fund_milestone': 'قسط جمع کروائیں',
    'start_work': 'کام شروع کریں',
    'submit_work': 'مکمل کام جمع کروائیں',
    'raise_dispute': 'مسئلہ رپورٹ کریں',
    'verified': 'تصدیق شدہ',
    'not_verified': 'غیر تصدیق شدہ',
    'awaiting_funding': 'رقم کا انتظار',
    'funded': 'رقم جمع ہے',
    'in_progress': 'کام جاری ہے',
    'submitted': 'منظوری کا انتظار',
    'payment_released': 'ادائیگی جاری ہو گئی',
    'easypaisa': 'ایزی پیسہ',
    'jazzcash': 'جاز کیش',
    'language': 'زبان',
    'english': 'English',
    'urdu': 'اردو',
    'logout': 'لاگ آؤٹ',
    'switch_to_worker': 'ورکر موڈ میں جائیں',
    'switch_to_customer': 'کسٹمر موڈ میں جائیں',
    'retry': 'دوبارہ کوشش کریں',
    'cancel': 'منسوخ کریں',
    'confirm': 'تصدیق کریں',
    'next': 'آگے',
    'back': 'پیچھے',
    'save': 'محفوظ کریں',
    'no_internet': 'انٹرنیٹ کنکشن نہیں ہے۔ براہ کرم نیٹ چیک کر کے دوبارہ کوشش کریں۔',
  };
}

class _AppLocalizationsDelegate extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  bool isSupported(Locale locale) => ['en', 'ur'].contains(locale.languageCode);

  @override
  Future<AppLocalizations> load(Locale locale) async => AppLocalizations(locale);

  @override
  bool shouldReload(covariant LocalizationsDelegate<AppLocalizations> old) => false;
}
