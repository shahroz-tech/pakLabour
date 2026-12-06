class ApiException implements Exception {
  const ApiException({
    required this.message,
    this.statusCode,
    this.code = 'UNKNOWN_ERROR',
  });

  final String message;
  final int? statusCode;
  final String code;

  @override
  String toString() => message;
}
