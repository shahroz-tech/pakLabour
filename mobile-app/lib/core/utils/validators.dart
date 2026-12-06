class AppValidators {
  AppValidators._();

  static final RegExp _pakPhoneRegex = RegExp(r'^(\+92|0)3\d{9}$');
  static final RegExp _emailRegex = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');

  static String? validatePakistaniPhone(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Please enter your mobile number.';
    }
    final cleaned = value.replaceAll(RegExp(r'[\s-]'), '');
    if (!_pakPhoneRegex.hasMatch(cleaned)) {
      return 'Enter a valid Pakistani number (e.g. 03001234567).';
    }
    return null;
  }

  static String? validateEmail(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Please enter your email address.';
    }
    if (!_emailRegex.hasMatch(value.trim())) {
      return 'Please enter a valid email address.';
    }
    return null;
  }

  static String? validateRequired(String? value, String fieldLabel) {
    if (value == null || value.trim().isEmpty) {
      return 'Please enter $fieldLabel.';
    }
    return null;
  }

  static String? validatePassword(String? value) {
    if (value == null || value.length < 8) {
      return 'Password must be at least 8 characters.';
    }
    return null;
  }

  static bool validateMilestoneAmountsMatch({
    required double totalAmount,
    required List<double> milestoneAmounts,
  }) {
    if (milestoneAmounts.isEmpty) return false;
    final sum = milestoneAmounts.fold<double>(0, (acc, v) => acc + v);
    return (sum - totalAmount).abs() < 0.01;
  }
}
