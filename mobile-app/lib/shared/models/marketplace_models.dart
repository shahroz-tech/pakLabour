class AppUser {
  const AppUser({
    required this.id,
    required this.fullName,
    required this.email,
    required this.accountType,
    required this.activeRole,
    required this.preferredLanguage,
    this.phone,
    this.city,
    this.area,
    this.avatarUrl,
    this.workerVerificationStatus,
  });

  final String id;
  final String fullName;
  final String email;
  final String? phone;
  final String accountType;
  final String activeRole;
  final String preferredLanguage;
  final String? city;
  final String? area;
  final String? avatarUrl;
  final String? workerVerificationStatus;

  bool get isWorkerMode => activeRole == 'WORKER';

  factory AppUser.fromJson(Map<String, dynamic> json) {
    return AppUser(
      id: json['id'] as String,
      fullName: (json['fullName'] as String?) ?? '',
      email: (json['email'] as String?) ?? '',
      phone: json['phone'] as String?,
      accountType: (json['accountType'] as String?) ?? 'CUSTOMER',
      activeRole: (json['activeRole'] as String?) ?? (json['accountType'] as String?) ?? 'CUSTOMER',
      preferredLanguage: (json['preferredLanguage'] as String?) ?? 'en',
      city: json['city'] as String?,
      area: json['address'] as String?,
      avatarUrl: json['avatarUrl'] as String?,
      workerVerificationStatus: json['workerVerificationStatus'] as String? ??
          (json['workerProfile'] is Map<String, dynamic>
              ? (json['workerProfile'] as Map<String, dynamic>)['verificationStatus'] as String?
              : null),
    );
  }

  AppUser copyWith({
    String? activeRole,
    String? preferredLanguage,
    String? city,
    String? fullName,
    String? avatarUrl,
  }) {
    return AppUser(
      id: id,
      fullName: fullName ?? this.fullName,
      email: email,
      phone: phone,
      accountType: accountType,
      activeRole: activeRole ?? this.activeRole,
      preferredLanguage: preferredLanguage ?? this.preferredLanguage,
      city: city ?? this.city,
      area: area,
      avatarUrl: avatarUrl ?? this.avatarUrl,
      workerVerificationStatus: workerVerificationStatus,
    );
  }
}

class CategoryModel {
  const CategoryModel({required this.id, required this.name, required this.slug, this.description});

  final String id;
  final String name;
  final String slug;
  final String? description;

  factory CategoryModel.fromJson(Map<String, dynamic> json) {
    return CategoryModel(
      id: json['id'] as String,
      name: json['name'] as String,
      slug: json['slug'] as String,
      description: json['description'] as String?,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'slug': slug,
        'description': description,
      };
}

class SkillModel {
  const SkillModel({required this.id, required this.name, this.categoryId});

  final String id;
  final String name;
  final String? categoryId;

  factory SkillModel.fromJson(Map<String, dynamic> json) {
    return SkillModel(
      id: json['id'] as String,
      name: json['name'] as String,
      categoryId: json['categoryId'] as String?,
    );
  }
}

class WorkerSummary {
  const WorkerSummary({
    required this.id,
    required this.fullName,
    required this.experienceYears,
    required this.averageRating,
    required this.totalReviews,
    required this.completedJobsCount,
    required this.verificationStatus,
    required this.availability,
    required this.skills,
    this.headline,
    this.bio,
    this.city,
    this.hourlyRatePkr,
    this.distanceKm,
    this.avatarUrl,
  });

  final String id;
  final String fullName;
  final String? headline;
  final String? bio;
  final int experienceYears;
  final double averageRating;
  final int totalReviews;
  final int completedJobsCount;
  final String verificationStatus;
  final String availability;
  final String? city;
  final double? hourlyRatePkr;
  final double? distanceKm;
  final String? avatarUrl;
  final List<String> skills;

  bool get isVerified => verificationStatus == 'VERIFIED';

  factory WorkerSummary.fromJson(Map<String, dynamic> json) {
    final user = (json['user'] as Map<String, dynamic>?) ?? {};
    final skillRows = (json['skills'] as List<dynamic>?) ?? [];
    return WorkerSummary(
      id: json['id'] as String,
      fullName: (user['fullName'] as String?) ?? 'Worker',
      headline: json['headline'] as String?,
      bio: json['bio'] as String?,
      experienceYears: (json['experienceYears'] as num?)?.toInt() ?? 0,
      averageRating: (json['averageRating'] as num?)?.toDouble() ?? 0,
      totalReviews: (json['totalReviews'] as num?)?.toInt() ?? 0,
      completedJobsCount: (json['completedJobsCount'] as num?)?.toInt() ?? 0,
      verificationStatus: (json['verificationStatus'] as String?) ?? 'NOT_SUBMITTED',
      availability: (json['availability'] as String?) ?? 'AVAILABLE',
      city: user['city'] as String?,
      hourlyRatePkr: json['hourlyRatePkr'] != null ? double.tryParse(json['hourlyRatePkr'].toString()) : null,
      distanceKm: (json['distanceKm'] as num?)?.toDouble(),
      avatarUrl: user['avatarUrl'] as String?,
      skills: skillRows
          .map((e) => ((e as Map<String, dynamic>)['skill'] as Map<String, dynamic>?)?['name'] as String?)
          .whereType<String>()
          .toList(),
    );
  }
}

class JobPosting {
  const JobPosting({
    required this.id,
    required this.title,
    required this.description,
    required this.budgetPkr,
    required this.city,
    required this.status,
    required this.categoryName,
    required this.bidsCount,
    this.customerName,
    this.area,
    this.estimatedDurationDays,
    this.workersNeeded = 1,
  });

  final String id;
  final String title;
  final String description;
  final double budgetPkr;
  final String city;
  final String? area;
  final String status;
  final String categoryName;
  final int bidsCount;
  final String? customerName;
  final int? estimatedDurationDays;
  final int workersNeeded;

  factory JobPosting.fromJson(Map<String, dynamic> json) {
    final cat = (json['category'] as Map<String, dynamic>?) ?? {};
    final cust = (json['customer'] as Map<String, dynamic>?) ?? {};
    final custUser = (cust['user'] as Map<String, dynamic>?) ?? {};
    final count = (json['_count'] as Map<String, dynamic>?) ?? {};
    return JobPosting(
      id: json['id'] as String,
      title: (json['title'] as String?) ?? '',
      description: (json['description'] as String?) ?? '',
      budgetPkr: double.tryParse(json['budgetPkr']?.toString() ?? '0') ?? 0,
      city: (json['city'] as String?) ?? '',
      area: json['area'] as String?,
      status: (json['status'] as String?) ?? 'OPEN',
      categoryName: (cat['name'] as String?) ?? 'General',
      bidsCount: (count['bids'] as num?)?.toInt() ?? 0,
      customerName: custUser['fullName'] as String?,
      estimatedDurationDays: (json['estimatedDurationDays'] as num?)?.toInt(),
      workersNeeded: (json['workersNeeded'] as num?)?.toInt() ?? 1,
    );
  }
}

class ProposalMilestoneItem {
  const ProposalMilestoneItem({
    required this.title,
    required this.description,
    required this.amountPkr,
    this.expectedCompletionDate,
  });

  final String title;
  final String description;
  final double amountPkr;
  final DateTime? expectedCompletionDate;

  factory ProposalMilestoneItem.fromJson(Map<String, dynamic> json) {
    return ProposalMilestoneItem(
      title: (json['title'] as String?) ?? '',
      description: (json['description'] as String?) ?? '',
      amountPkr: double.tryParse(json['amountPkr']?.toString() ?? '0') ?? 0,
      expectedCompletionDate: json['expectedCompletionDate'] != null
          ? DateTime.tryParse(json['expectedCompletionDate'].toString())
          : null,
    );
  }

  Map<String, dynamic> toJson() => {
        'title': title,
        'description': description,
        'amountPkr': amountPkr,
        if (expectedCompletionDate != null)
          'expectedCompletionDate': expectedCompletionDate!.toIso8601String(),
      };
}

class ProposalModel {
  const ProposalModel({
    required this.id,
    required this.jobId,
    required this.proposedAmountPkr,
    required this.estimatedDurationDays,
    required this.status,
    required this.workerName,
    required this.workerRating,
    required this.workerVerified,
    required this.milestones,
    this.message,
  });

  final String id;
  final String jobId;
  final double proposedAmountPkr;
  final int estimatedDurationDays;
  final String status;
  final String workerName;
  final double workerRating;
  final bool workerVerified;
  final String? message;
  final List<ProposalMilestoneItem> milestones;

  factory ProposalModel.fromJson(Map<String, dynamic> json) {
    final worker = (json['worker'] as Map<String, dynamic>?) ?? {};
    final wUser = (worker['user'] as Map<String, dynamic>?) ?? {};
    final msList = (json['proposedMilestones'] as List<dynamic>?) ?? [];
    return ProposalModel(
      id: json['id'] as String,
      jobId: (json['jobId'] as String?) ?? '',
      proposedAmountPkr: double.tryParse(json['proposedAmountPkr']?.toString() ?? '0') ?? 0,
      estimatedDurationDays: (json['estimatedDurationDays'] as num?)?.toInt() ?? 1,
      status: (json['status'] as String?) ?? 'PENDING',
      workerName: (wUser['fullName'] as String?) ?? 'Worker',
      workerRating: (worker['averageRating'] as num?)?.toDouble() ?? 0,
      workerVerified: worker['verificationStatus'] == 'VERIFIED',
      message: json['message'] as String?,
      milestones: msList.map((e) => ProposalMilestoneItem.fromJson(e as Map<String, dynamic>)).toList(),
    );
  }
}

class MilestoneModel {
  const MilestoneModel({
    required this.id,
    required this.sequenceNumber,
    required this.title,
    required this.description,
    required this.amountPkr,
    required this.status,
    required this.revisionCount,
    required this.maxRevisions,
    this.paymentStatus = 'UNPAID',
    this.expectedEndDate,
    this.submissions = const [],
    this.revisions = const [],
  });

  final String id;
  final int sequenceNumber;
  final String title;
  final String description;
  final double amountPkr;
  final String status;
  final String paymentStatus;
  final int revisionCount;
  final int maxRevisions;
  final DateTime? expectedEndDate;
  final List<Map<String, dynamic>> submissions;
  final List<Map<String, dynamic>> revisions;

  bool get isPaid => paymentStatus == 'CONFIRMED';
  bool get isPaymentReported => paymentStatus == 'PAYMENT_REPORTED';
  bool get isWorkApproved => status == 'APPROVED' || status == 'PAYMENT_RELEASED';

  factory MilestoneModel.fromJson(Map<String, dynamic> json) {
    return MilestoneModel(
      id: json['id'] as String,
      sequenceNumber: (json['sequenceNumber'] as num?)?.toInt() ?? 1,
      title: (json['title'] as String?) ?? '',
      description: (json['description'] as String?) ?? '',
      amountPkr: double.tryParse(json['amountPkr']?.toString() ?? '0') ?? 0,
      status: (json['status'] as String?) ?? 'IN_PROGRESS',
      paymentStatus: (json['paymentStatus'] as String?) ?? 'UNPAID',
      revisionCount: (json['revisionCount'] as num?)?.toInt() ?? 0,
      maxRevisions: (json['maxRevisions'] as num?)?.toInt() ?? 3,
      expectedEndDate: json['expectedEndDate'] != null ? DateTime.tryParse(json['expectedEndDate'].toString()) : null,
      submissions: ((json['submissions'] as List<dynamic>?) ?? []).cast<Map<String, dynamic>>(),
      revisions: ((json['revisions'] as List<dynamic>?) ?? []).cast<Map<String, dynamic>>(),
    );
  }
}

class OrderModel {
  const OrderModel({
    required this.id,
    required this.orderRef,
    required this.jobTitle,
    required this.customerName,
    required this.workerName,
    required this.agreedAmountPkr,
    required this.platformCommissionPkr,
    required this.orderStatus,
    required this.milestones,
    this.paymentStatus = 'UNPAID',
  });

  final String id;
  final String orderRef;
  final String jobTitle;
  final String customerName;
  final String workerName;
  final double agreedAmountPkr;
  final double platformCommissionPkr;
  final String orderStatus;
  final String paymentStatus;
  final List<MilestoneModel> milestones;

  /// Amount the worker has actually confirmed receiving.
  double get paidAmountPkr =>
      milestones.where((m) => m.isPaid).fold(0, (acc, m) => acc + m.amountPkr);

  /// Amount the customer has reported paying but the worker has not confirmed yet.
  double get reportedAmountPkr =>
      milestones.where((m) => m.isPaymentReported).fold(0, (acc, m) => acc + m.amountPkr);

  double get remainingAmountPkr => (agreedAmountPkr - paidAmountPkr).clamp(0, agreedAmountPkr);

  factory OrderModel.fromJson(Map<String, dynamic> json) {
    final job = (json['job'] as Map<String, dynamic>?) ?? {};
    final cust = ((json['customer'] as Map<String, dynamic>?)?['user'] as Map<String, dynamic>?) ?? {};
    final work = ((json['worker'] as Map<String, dynamic>?)?['user'] as Map<String, dynamic>?) ?? {};
    final ms = (json['milestones'] as List<dynamic>?) ?? [];
    return OrderModel(
      id: json['id'] as String,
      orderRef: (json['orderRef'] as String?) ?? (json['id'] as String),
      jobTitle: (job['title'] as String?) ?? 'Construction Order',
      customerName: (cust['fullName'] as String?) ?? 'Customer',
      workerName: (work['fullName'] as String?) ?? 'Worker',
      agreedAmountPkr: double.tryParse(json['agreedAmountPkr']?.toString() ?? '0') ?? 0,
      platformCommissionPkr: double.tryParse(json['platformCommissionPkr']?.toString() ?? '0') ?? 0,
      orderStatus: (json['orderStatus'] as String?) ?? 'ACTIVE',
      paymentStatus: (json['paymentStatus'] as String?) ?? 'UNPAID',
      milestones: ms.map((e) => MilestoneModel.fromJson(e as Map<String, dynamic>)).toList(),
    );
  }
}

/// A worker's preferred peer-to-peer receiving account (JazzCash / Easypaisa /
/// Raast / Bank / Cash).
class WorkerPaymentMethodModel {
  const WorkerPaymentMethodModel({
    required this.id,
    required this.method,
    required this.accountTitle,
    required this.accountNumber,
    required this.isDefault,
    this.bankName,
    this.qrImageUrl,
    this.ownershipConfirmed = false,
    this.ownershipConfirmedAt,
  });

  final String id;
  final String method;
  final String accountTitle;
  final String accountNumber;
  final String? bankName;
  final String? qrImageUrl;
  final bool ownershipConfirmed;
  final DateTime? ownershipConfirmedAt;
  final bool isDefault;

  String get methodLabel => switch (method) {
        'JAZZCASH' => 'JazzCash',
        'EASYPAISA' => 'Easypaisa',
        'RAAST' => 'Raast',
        'BANK_TRANSFER' => bankName != null && bankName!.isNotEmpty ? 'Bank - $bankName' : 'Bank Transfer',
        'CASH' => 'Cash',
        _ => method,
      };

  factory WorkerPaymentMethodModel.fromJson(Map<String, dynamic> json) {
    return WorkerPaymentMethodModel(
      id: json['id'] as String,
      method: (json['method'] as String?) ?? 'CASH',
      accountTitle: (json['accountTitle'] as String?) ?? '',
      accountNumber: (json['accountNumber'] as String?) ?? '',
      bankName: json['bankName'] as String?,
      qrImageUrl: json['qrImageUrl'] as String?,
      ownershipConfirmed: json['ownershipConfirmed'] == true,
      ownershipConfirmedAt: json['ownershipConfirmedAt'] != null
          ? DateTime.tryParse(json['ownershipConfirmedAt'].toString())
          : null,
      isDefault: json['isDefault'] == true,
    );
  }
}

class DirectPaymentAuditEntry {
  const DirectPaymentAuditEntry({
    required this.id,
    required this.actorRole,
    required this.toStatus,
    this.fromStatus,
    this.note,
    this.createdAt,
  });

  final String id;
  final String actorRole;
  final String? fromStatus;
  final String toStatus;
  final String? note;
  final DateTime? createdAt;

  factory DirectPaymentAuditEntry.fromJson(Map<String, dynamic> json) {
    return DirectPaymentAuditEntry(
      id: json['id'] as String,
      actorRole: (json['actorRole'] as String?) ?? '',
      fromStatus: json['fromStatus'] as String?,
      toStatus: (json['toStatus'] as String?) ?? '',
      note: json['note'] as String?,
      createdAt: json['createdAt'] != null ? DateTime.tryParse(json['createdAt'].toString()) : null,
    );
  }
}

/// A recorded peer-to-peer payment report/confirmation for an order/milestone.
class DirectPaymentModel {
  const DirectPaymentModel({
    required this.id,
    required this.amountPkr,
    required this.method,
    required this.status,
    this.milestoneId,
    this.transactionRef,
    this.note,
    this.confirmationMethod,
    this.disputeReason,
    this.reportedAt,
    this.confirmedAt,
    this.createdAt,
    this.auditLogs = const [],
  });

  final String id;
  final double amountPkr;
  final String method;
  final String status;
  final String? milestoneId;
  final String? transactionRef;
  final String? note;
  final String? confirmationMethod;
  final String? disputeReason;
  final DateTime? reportedAt;
  final DateTime? confirmedAt;
  final DateTime? createdAt;
  final List<DirectPaymentAuditEntry> auditLogs;

  bool get isManuallyConfirmed =>
      status == 'CONFIRMED' && confirmationMethod == 'MANUAL_WORKER_CONFIRMATION';

  static const Map<String, String> _methodLabels = {
    'JAZZCASH': 'JazzCash',
    'EASYPAISA': 'Easypaisa',
    'RAAST': 'Raast',
    'BANK_TRANSFER': 'Bank Transfer',
    'CASH': 'Cash',
  };

  String get methodLabel => _methodLabels[method] ?? method;

  factory DirectPaymentModel.fromJson(Map<String, dynamic> json) {
    final rawLogs = (json['auditLogs'] as List<dynamic>?) ?? const [];
    return DirectPaymentModel(
      id: json['id'] as String,
      amountPkr: double.tryParse(json['amountPkr']?.toString() ?? '0') ?? 0,
      method: (json['method'] as String?) ?? 'CASH',
      status: (json['status'] as String?) ?? 'PAYMENT_REPORTED',
      milestoneId: json['milestoneId'] as String?,
      transactionRef: json['transactionRef'] as String?,
      note: json['note'] as String?,
      confirmationMethod: json['confirmationMethod'] as String?,
      disputeReason: json['disputeReason'] as String?,
      reportedAt: json['reportedAt'] != null ? DateTime.tryParse(json['reportedAt'].toString()) : null,
      confirmedAt: json['confirmedAt'] != null ? DateTime.tryParse(json['confirmedAt'].toString()) : null,
      createdAt: json['createdAt'] != null ? DateTime.tryParse(json['createdAt'].toString()) : null,
      auditLogs: rawLogs
          .map((e) => DirectPaymentAuditEntry.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }
}

/// The signed-in worker's own profile settings — job alerts, radius and the
/// preferred work location used for distance-based job matching.
class MyWorkerProfile {
  const MyWorkerProfile({
    required this.serviceRadiusKm,
    required this.jobAlertsEnabled,
    required this.alertCategoryIds,
    this.latitude,
    this.longitude,
  });

  final int serviceRadiusKm;
  final bool jobAlertsEnabled;
  final List<String> alertCategoryIds;
  final double? latitude;
  final double? longitude;

  bool get hasLocation => latitude != null && longitude != null;

  factory MyWorkerProfile.fromJson(Map<String, dynamic> json) {
    return MyWorkerProfile(
      serviceRadiusKm: (json['serviceRadiusKm'] as num?)?.toInt() ?? 20,
      jobAlertsEnabled: json['jobAlertsEnabled'] != false,
      alertCategoryIds:
          ((json['alertCategoryIds'] as List<dynamic>?) ?? const []).map((e) => e.toString()).toList(),
      latitude: (json['latitude'] as num?)?.toDouble(),
      longitude: (json['longitude'] as num?)?.toDouble(),
    );
  }
}

class WorkerWalletModel {
  const WorkerWalletModel({
    required this.totalEarnedPkr,
    required this.pendingEarningsPkr,
    required this.availableBalancePkr,
    required this.withdrawnAmountPkr,
    required this.platformCommissionTotalPkr,
  });

  final double totalEarnedPkr;
  final double pendingEarningsPkr;
  final double availableBalancePkr;
  final double withdrawnAmountPkr;
  final double platformCommissionTotalPkr;

  factory WorkerWalletModel.fromJson(Map<String, dynamic> json) {
    return WorkerWalletModel(
      totalEarnedPkr: double.tryParse(json['totalEarnedPkr']?.toString() ?? '0') ?? 0,
      pendingEarningsPkr: double.tryParse(json['pendingEarningsPkr']?.toString() ?? '0') ?? 0,
      availableBalancePkr: double.tryParse(json['availableBalancePkr']?.toString() ?? '0') ?? 0,
      withdrawnAmountPkr: double.tryParse(json['withdrawnAmountPkr']?.toString() ?? '0') ?? 0,
      platformCommissionTotalPkr: double.tryParse(json['platformCommissionTotalPkr']?.toString() ?? '0') ?? 0,
    );
  }
}

class WithdrawalRequestModel {
  const WithdrawalRequestModel({
    required this.id,
    required this.amountPkr,
    required this.method,
    required this.accountNumberMasked,
    required this.status,
    required this.requestedAt,
  });

  final String id;
  final double amountPkr;
  final String method;
  final String accountNumberMasked;
  final String status;
  final DateTime requestedAt;

  factory WithdrawalRequestModel.fromJson(Map<String, dynamic> json) {
    return WithdrawalRequestModel(
      id: json['id'] as String,
      amountPkr: double.tryParse(json['amountPkr']?.toString() ?? '0') ?? 0,
      method: (json['method'] as String?) ?? 'EASYPAISA',
      accountNumberMasked: (json['accountNumberMasked'] as String?) ?? '',
      status: (json['status'] as String?) ?? 'PENDING',
      requestedAt: DateTime.tryParse(json['requestedAt']?.toString() ?? '') ?? DateTime.now(),
    );
  }
}
