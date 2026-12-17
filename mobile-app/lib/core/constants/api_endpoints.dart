class ApiEndpoints {
  ApiEndpoints._();

  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:4000/api/v1',
  );

  static const String socketUrl = String.fromEnvironment(
    'SOCKET_URL',
    defaultValue: 'http://10.0.2.2:4000',
  );

  // Auth
  static const String register = '/auth/register';
  static const String login = '/auth/login';
  static const String refresh = '/auth/refresh';
  static const String logout = '/auth/logout';
  static const String forgotPassword = '/auth/forgot-password';
  static const String resetPassword = '/auth/reset-password';
  static const String me = '/auth/me';
  static const String switchRole = '/auth/switch-role';
  static const String deleteAccount = '/auth/account';

  // Catalog & Discovery
  static const String categories = '/categories';
  static const String skills = '/skills';
  static const String workers = '/workers';
  static String workerDetail(String id) => '/workers/$id';
  static const String workerMyProfile = '/workers/me/profile';
  static const String workerVerification = '/workers/me/verification';
  static const String recommendedWorkers = '/recommendations/workers';

  // Jobs & Bids
  static const String jobs = '/jobs';
  static const String myJobs = '/jobs/my';
  static String jobBids(String jobId) => '/jobs/$jobId/bids';
  static String acceptBid(String bidId) => '/bids/$bidId/accept';

  // Orders & Milestones
  static const String orders = '/orders';
  static String orderDetail(String id) => '/orders/$id';
  static String startMilestone(String orderId, String msId) => '/orders/$orderId/milestones/$msId/start';
  static String submitMilestone(String orderId, String msId) => '/orders/$orderId/milestones/$msId/submit';
  static String approveMilestone(String orderId, String msId) => '/orders/$orderId/milestones/$msId/approve';
  static String revisionMilestone(String orderId, String msId) => '/orders/$orderId/milestones/$msId/revision';
  static String orderDisputes(String orderId) => '/orders/$orderId/disputes';
  static String orderReviews(String orderId) => '/orders/$orderId/reviews';

  // Payments, Earnings & Withdrawals
  static String initiateMilestonePayment(String msId) => '/payments/milestones/$msId/initiate';
  static String verifyPayment(String paymentId) => '/payments/$paymentId/verify';
  static const String workerEarnings = '/worker/earnings';
  static const String workerWithdrawals = '/worker/withdrawals';

  // Direct (peer-to-peer) payments — no escrow, no wallet
  static const String workerPaymentMethods = '/worker/payment-methods';
  static String workerPaymentMethod(String id) => '/worker/payment-methods/$id';
  static String orderPaymentMethods(String orderId) => '/orders/$orderId/payment-methods';
  static String orderPayments(String orderId) => '/orders/$orderId/payments';
  static String reportOrderPayment(String orderId) => '/orders/$orderId/payments/report';
  static String confirmOrderPayment(String orderId, String paymentId) =>
      '/orders/$orderId/payments/$paymentId/confirm';
  static String disputeOrderPayment(String orderId, String paymentId) =>
      '/orders/$orderId/payments/$paymentId/dispute';
  static String cancelOrderPayment(String orderId, String paymentId) =>
      '/orders/$orderId/payments/$paymentId/cancel';

  // Storage (Cloudflare R2 via backend — presigned uploads)
  static const String storageUploads = '/storage/uploads';
  static String storageConfirm(String fileId) => '/storage/uploads/$fileId/confirm';
  static const String storageFiles = '/storage/files';
  static String storageFile(String fileId) => '/storage/files/$fileId';
  static String storageFileContent(String fileId) => '/storage/files/$fileId/content';
  static String storageFileSignedUrl(String fileId) => '/storage/files/$fileId/signed-url';

  // Comms, Notifications, Content & Support
  static const String conversations = '/conversations';
  static const String directConversation = '/conversations/direct';
  static String conversationMessages(String id) => '/conversations/$id/messages';
  static String conversationRead(String id) => '/conversations/$id/read';
  static const String notifications = '/notifications';
  static String markNotificationRead(String id) => '/notifications/$id/read';
  static const String notificationsReadAll = '/notifications/read-all';
  static const String notificationsUnreadCount = '/notifications/unread-count';
  static const String notificationDeviceToken = '/notifications/device-token';
  static const String notificationPreferences = '/notifications/preferences';
  static const String publicContent = '/content/public';
  static const String supportTickets = '/support/tickets';
}
