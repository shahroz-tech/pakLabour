import 'package:intl/intl.dart';

class CurrencyFormatter {
  CurrencyFormatter._();

  static final NumberFormat _pkrFormat = NumberFormat('#,##0', 'en_PK');

  static String formatPkr(num amount) {
    return 'PKR ${_pkrFormat.format(amount)}';
  }
}
