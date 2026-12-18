import { apiClient } from '@/lib/api';
import type {
  ActiveRole,
  AppNotification,
  AuthUser,
  BidProposal,
  CategoryItem,
  ChatMessage,
  ConversationItem,
  JobPosting,
  OrderDetail,
  ProposalMilestoneItem,
  SkillItem,
  WithdrawalRequest,
  WorkerSummary,
  WorkerWallet
} from '@/types/api';

export const authService = {
  async login(identifier: string, password: string) {
    const res = await apiClient.post('/auth/login', { identifier, password });
    return res.data.data as { user: AuthUser; accessToken: string; refreshToken: string };
  },
  async register(payload: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    accountType: ActiveRole;
    city?: string;
    area?: string;
    preferredLanguage?: string;
  }) {
    const res = await apiClient.post('/auth/register', payload);
    return res.data.data as { user: AuthUser; accessToken: string; refreshToken: string };
  },
  async logout() {
    await apiClient.post('/auth/logout');
  },
  async me() {
    const res = await apiClient.get('/auth/me');
    return res.data.data as AuthUser;
  },
  async updateMe(payload: { fullName?: string; city?: string; address?: string; preferredLanguage?: string }) {
    const res = await apiClient.patch('/auth/me', payload);
    return res.data.data as AuthUser;
  },
  async switchRole(targetRole: ActiveRole) {
    const res = await apiClient.post('/auth/switch-role', { targetRole });
    return res.data.data as { activeRole: ActiveRole };
  },
  async forgotPassword(identifier: string) {
    const res = await apiClient.post('/auth/forgot-password', { identifier });
    return res.data.data as { message: string };
  },
  async resetPassword(token: string, newPassword: string) {
    const res = await apiClient.post('/auth/reset-password', { token, newPassword });
    return res.data.data as { message: string };
  }
};

export const marketplaceService = {
  async getCategories() {
    const res = await apiClient.get('/categories');
    return res.data.data as CategoryItem[];
  },
  async getSkills(categoryId?: string) {
    const res = await apiClient.get('/skills', { params: categoryId ? { categoryId } : undefined });
    return res.data.data as SkillItem[];
  },
  async searchWorkers(params: Record<string, string | number | boolean | undefined>) {
    const res = await apiClient.get('/workers', { params });
    return {
      workers: res.data.data as WorkerSummary[],
      meta: res.data.meta as { page: number; limit: number; total: number; totalPages: number } | undefined
    };
  },
  async getWorkerProfile(workerId: string) {
    const res = await apiClient.get(`/workers/${workerId}`);
    return res.data.data as WorkerSummary;
  },
  async updateMyWorkerProfile(payload: {
    headline?: string;
    bio?: string;
    experienceYears?: number;
    hourlyRatePkr?: number;
    availability?: string;
    serviceRadiusKm?: number;
    portfolioUrls?: string[];
    skillIds?: string[];
  }) {
    const res = await apiClient.patch('/workers/me/profile', payload);
    return res.data.data as WorkerSummary;
  },
  async submitVerification(payload: {
    documentType: 'CNIC' | 'TRADE_CERTIFICATE' | 'CONTRACTOR_LICENSE';
    documentNumberMask: string;
    documentUrls: string[];
  }) {
    const res = await apiClient.post('/workers/me/verification', payload);
    return res.data.data;
  },
  async toggleSaveWorker(workerId: string) {
    const res = await apiClient.post(`/workers/${workerId}/save`);
    return res.data.data as { saved: boolean };
  },
  async getRecommendedWorkers(city?: string) {
    const res = await apiClient.get('/recommendations/workers', { params: city ? { city } : undefined });
    return res.data.data as { source: string; workers: WorkerSummary[] };
  },
  async searchJobs(params: Record<string, string | number | undefined>) {
    const res = await apiClient.get('/jobs', { params });
    return {
      jobs: res.data.data as JobPosting[],
      meta: res.data.meta as { page: number; limit: number; total: number; totalPages: number } | undefined
    };
  },
  async getJobDetail(jobId: string) {
    const res = await apiClient.get(`/jobs/${jobId}`);
    return res.data.data as JobPosting & { project?: { id: string; orderRef?: string; orderStatus: string } | null };
  },
  async getMyJobs() {
    const res = await apiClient.get('/jobs/my');
    return res.data.data as JobPosting[];
  },
  async createJob(payload: {
    title: string;
    description: string;
    categoryId: string;
    budgetMinPkr?: number;
    budgetPkr: number;
    estimatedDurationDays?: number;
    workersNeeded?: number;
    experienceMinYears?: number;
    city: string;
    area?: string;
    address?: string;
    skillIds?: string[];
    imageUrls?: string[];
    documentUrls?: string[];
    startsAt?: string;
    endsAt?: string;
    isDraft?: boolean;
  }) {
    const res = await apiClient.post('/jobs', payload);
    return res.data.data as JobPosting;
  },
  async updateJob(jobId: string, payload: Record<string, unknown>) {
    const res = await apiClient.patch(`/jobs/${jobId}`, payload);
    return res.data.data as JobPosting;
  },
  async deleteJob(jobId: string) {
    const res = await apiClient.delete(`/jobs/${jobId}`);
    return res.data.data as { deleted: boolean };
  },
  async getRecommendedJobs() {
    const res = await apiClient.get('/recommendations/jobs');
    return res.data.data as { source: string; jobs: JobPosting[] };
  }
};

export const ordersService = {
  async getJobBids(jobId: string) {
    const res = await apiClient.get(`/jobs/${jobId}/bids`);
    return res.data.data as BidProposal[];
  },
  async getMyBids() {
    const res = await apiClient.get('/bids/my');
    return res.data.data as BidProposal[];
  },
  async submitBid(
    jobId: string,
    payload: {
      proposedAmountPkr: number;
      estimatedDurationDays: number;
      message?: string;
      relevantExperience?: string;
      proposedMilestones: ProposalMilestoneItem[];
    }
  ) {
    const res = await apiClient.post(`/jobs/${jobId}/bids`, payload);
    return res.data.data as BidProposal;
  },
  async withdrawBid(bidId: string) {
    const res = await apiClient.post(`/bids/${bidId}/withdraw`);
    return res.data.data as BidProposal;
  },
  async rejectBid(bidId: string) {
    const res = await apiClient.post(`/bids/${bidId}/reject`);
    return res.data.data as BidProposal;
  },
  async acceptBid(bidId: string, contractTerms?: string) {
    const res = await apiClient.post(`/bids/${bidId}/accept`, contractTerms ? { contractTerms } : {});
    return res.data.data as OrderDetail;
  },
  async getOrders() {
    const res = await apiClient.get('/orders');
    return res.data.data as OrderDetail[];
  },
  async getOrderDetail(orderId: string) {
    const res = await apiClient.get(`/orders/${orderId}`);
    return res.data.data as OrderDetail;
  },
  async startMilestone(orderId: string, milestoneId: string) {
    const res = await apiClient.post(`/orders/${orderId}/milestones/${milestoneId}/start`);
    return res.data.data;
  },
  async submitMilestone(orderId: string, milestoneId: string, payload: { notes: string; photoUrls?: string[] }) {
    const res = await apiClient.post(`/orders/${orderId}/milestones/${milestoneId}/submit`, payload);
    return res.data.data;
  },
  async approveMilestone(orderId: string, milestoneId: string) {
    const res = await apiClient.post(`/orders/${orderId}/milestones/${milestoneId}/approve`);
    return res.data.data;
  },
  async requestRevision(
    orderId: string,
    milestoneId: string,
    payload: { explanation: string; requiredCorrections: string }
  ) {
    const res = await apiClient.post(`/orders/${orderId}/milestones/${milestoneId}/revision`, payload);
    return res.data.data;
  },
  async raiseDispute(
    orderId: string,
    payload: { milestoneId?: string; type: string; summary: string }
  ) {
    const res = await apiClient.post(`/orders/${orderId}/disputes`, payload);
    return res.data.data;
  },
  async submitReview(orderId: string, payload: { rating: number; comment: string }) {
    const res = await apiClient.post(`/orders/${orderId}/reviews`, payload);
    return res.data.data;
  }
};

export const paymentsService = {
  async initiateMilestonePayment(milestoneId: string, provider: 'EASYPAISA' | 'JAZZCASH', idempotencyKey: string) {
    const res = await apiClient.post(`/payments/milestones/${milestoneId}/initiate`, { provider, idempotencyKey });
    return res.data.data as {
      payment: { id: string; status: string; amountPkr: string | number };
      checkout?: { checkoutUrl?: string; provider?: string; payload?: Record<string, string> };
    };
  },
  async verifyPayment(paymentId: string) {
    const res = await apiClient.get(`/payments/${paymentId}/verify`);
    return res.data.data as { id: string; status: string; paidAt?: string | null; receiptNumber?: string | null };
  },
  async getWorkerEarnings() {
    const res = await apiClient.get('/worker/earnings');
    return res.data.data as {
      wallet: WorkerWallet;
      ledger: Array<{ id: string; type: string; amountPkr: string | number; description: string; createdAt: string }>;
    };
  },
  async getWithdrawals() {
    const res = await apiClient.get('/worker/withdrawals');
    return res.data.data as WithdrawalRequest[];
  },
  async requestWithdrawal(payload: {
    amountPkr: number;
    method: 'EASYPAISA' | 'JAZZCASH';
    accountTitle: string;
    accountNumber: string;
    idempotencyKey: string;
  }) {
    const res = await apiClient.post('/worker/withdrawals', payload);
    return res.data.data as WithdrawalRequest;
  }
};

export const directPaymentsService = {
  async getWorkerPaymentMethods() {
    const res = await apiClient.get('/worker/payment-methods');
    return res.data.data as Array<{
      id: string;
      method: 'JAZZCASH' | 'EASYPAISA' | 'RAAST' | 'BANK_TRANSFER' | 'CASH';
      accountTitle: string;
      accountNumber: string;
      bankName?: string | null;
      qrImageUrl?: string | null;
      ownershipConfirmed?: boolean;
      isDefault: boolean;
    }>;
  },
  async addWorkerPaymentMethod(payload: {
    method: 'JAZZCASH' | 'EASYPAISA' | 'RAAST' | 'BANK_TRANSFER' | 'CASH';
    accountTitle: string;
    accountNumber: string;
    bankName?: string;
    ownershipConfirmed: boolean;
    isDefault?: boolean;
  }) {
    const res = await apiClient.post('/worker/payment-methods', payload);
    return res.data.data;
  },
  async deleteWorkerPaymentMethod(id: string) {
    const res = await apiClient.delete(`/worker/payment-methods/${id}`);
    return res.data.data;
  },
  async getOrderPaymentMethods(orderId: string) {
    const res = await apiClient.get(`/orders/${orderId}/payment-methods`);
    return res.data.data as {
      workerName: string;
      methods: Array<{
        id: string;
        method: 'JAZZCASH' | 'EASYPAISA' | 'RAAST' | 'BANK_TRANSFER' | 'CASH';
        accountTitle: string;
        accountNumber: string;
        bankName?: string | null;
        qrImageUrl?: string | null;
        ownershipConfirmed?: boolean;
        isDefault: boolean;
      }>;
    };
  },
  async getOrderPayments(orderId: string) {
    const res = await apiClient.get(`/orders/${orderId}/payments`);
    return res.data.data as Array<{
      id: string;
      projectId: string;
      milestoneId?: string | null;
      amountPkr: string | number;
      method: string;
      transactionRef?: string | null;
      note?: string | null;
      status: string;
      confirmationMethod?: string | null;
      disputeReason?: string | null;
      createdAt: string;
    }>;
  },
  async reportOrderPayment(
    orderId: string,
    payload: {
      milestoneId?: string;
      method: string;
      transactionRef?: string;
      note?: string;
      idempotencyKey: string;
    }
  ) {
    const res = await apiClient.post(`/orders/${orderId}/payments/report`, payload);
    return res.data.data;
  },
  async confirmOrderPayment(orderId: string, paymentId: string) {
    const res = await apiClient.post(`/orders/${orderId}/payments/${paymentId}/confirm`);
    return res.data.data;
  },
  async disputeOrderPayment(orderId: string, paymentId: string, reason?: string) {
    const res = await apiClient.post(`/orders/${orderId}/payments/${paymentId}/dispute`, reason ? { reason } : {});
    return res.data.data;
  },
  async cancelOrderPayment(orderId: string, paymentId: string) {
    const res = await apiClient.post(`/orders/${orderId}/payments/${paymentId}/cancel`);
    return res.data.data;
  }
};

export const commsService = {
  async getPublicContent() {
    const res = await apiClient.get('/content/public');
    return res.data.data as Array<{ id: string; key: string; title: string; body: string }>;
  },
  async getConversations() {
    const res = await apiClient.get('/conversations');
    return res.data.data as ConversationItem[];
  },
  async openConversation(jobId: string) {
    const res = await apiClient.post('/conversations', { jobId });
    return res.data.data as ConversationItem;
  },
  async getMessages(conversationId: string) {
    const res = await apiClient.get(`/conversations/${conversationId}/messages`);
    return res.data.data as ChatMessage[];
  },
  async sendMessage(conversationId: string, payload: { body: string; imageUrl?: string }) {
    const res = await apiClient.post(`/conversations/${conversationId}/messages`, payload);
    return res.data.data as ChatMessage;
  },
  async getNotifications() {
    const res = await apiClient.get('/notifications');
    return res.data.data as AppNotification[];
  },
  async markRead(notificationId: string) {
    await apiClient.post(`/notifications/${notificationId}/read`);
  },
  async markAllRead() {
    await apiClient.post('/notifications/read-all');
  },
  async submitSupportTicket(payload: { category: string; subject: string; message: string }) {
    const res = await apiClient.post('/support/tickets', payload);
    return res.data.data as { id: string; ticketNumber: string };
  }
};
