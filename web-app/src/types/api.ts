export type ActiveRole = 'CUSTOMER' | 'WORKER';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  phone?: string | null;
  accountType: ActiveRole;
  activeRole: ActiveRole;
  preferredLanguage: string;
  city?: string | null;
  address?: string | null;
  avatarUrl?: string | null;
  workerVerificationStatus?: 'NOT_SUBMITTED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
}

export interface CategoryItem {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  icon?: string | null;
}

export interface SkillItem {
  id: string;
  name: string;
  categoryId?: string | null;
}

export interface WorkerSummary {
  id: string;
  headline?: string | null;
  bio?: string | null;
  experienceYears: number;
  hourlyRatePkr?: string | number | null;
  averageRating: number;
  totalReviews: number;
  completedJobsCount: number;
  verificationStatus: 'NOT_SUBMITTED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
  availability: 'AVAILABLE' | 'BUSY' | 'UNAVAILABLE';
  serviceRadiusKm?: number | null;
  portfolioUrls?: string[];
  distanceKm?: number | null;
  user: {
    id: string;
    fullName: string;
    avatarUrl?: string | null;
    city?: string | null;
  };
  skills?: Array<{
    skill: SkillItem;
  }>;
  reviews?: Array<{
    id: string;
    rating: number;
    comment?: string | null;
    createdAt: string;
    author?: { fullName: string };
  }>;
}

export interface JobPosting {
  id: string;
  title: string;
  description: string;
  budgetMinPkr?: string | number | null;
  budgetPkr: string | number;
  estimatedDurationDays?: number | null;
  workersNeeded: number;
  experienceMinYears: number;
  city: string;
  area?: string | null;
  status: string;
  isDraft: boolean;
  imageUrls?: string[];
  documentUrls?: string[];
  distanceKm?: number | null;
  matchReasons?: string[];
  createdAt: string;
  category?: CategoryItem | null;
  customer?: {
    id: string;
    user: { id: string; fullName: string; city?: string | null };
  };
  skills?: Array<{ skill: SkillItem }>;
  _count?: { bids: number };
}

export interface ProposalMilestoneItem {
  id?: string;
  sequenceNumber?: number;
  title: string;
  description: string;
  amountPkr: number;
  expectedCompletionDate?: string | null;
  deliverables?: string | null;
}

export interface BidProposal {
  id: string;
  jobId: string;
  workerId: string;
  proposedAmountPkr: string | number;
  estimatedDurationDays: number;
  message?: string | null;
  relevantExperience?: string | null;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN';
  createdAt: string;
  worker?: WorkerSummary;
  job?: JobPosting;
  proposedMilestones: ProposalMilestoneItem[];
}

export type MilestoneStatus =
  | 'DRAFT'
  | 'AWAITING_FUNDING'
  | 'PAYMENT_PROCESSING'
  | 'FUNDED'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'REVISION_REQUESTED'
  | 'APPROVED'
  | 'PAYMENT_RELEASED'
  | 'DISPUTED'
  | 'REFUNDED'
  | 'CANCELLED';

export type DirectPaymentStatus =
  | 'UNPAID'
  | 'PAYMENT_REPORTED'
  | 'CONFIRMED'
  | 'DISPUTED'
  | 'CANCELLED';

export interface WorkerPaymentMethod {
  id: string;
  method: 'JAZZCASH' | 'EASYPAISA' | 'RAAST' | 'BANK_TRANSFER' | 'CASH';
  accountTitle: string;
  accountNumber: string;
  bankName?: string | null;
  qrImageUrl?: string | null;
  ownershipConfirmed?: boolean;
  isDefault: boolean;
}

export interface DirectPayment {
  id: string;
  projectId: string;
  milestoneId?: string | null;
  amountPkr: string | number;
  method: string;
  transactionRef?: string | null;
  note?: string | null;
  status: DirectPaymentStatus;
  confirmationMethod?: string | null;
  disputeReason?: string | null;
  reportedAt?: string;
  confirmedAt?: string | null;
  createdAt: string;
}

export interface ProjectMilestone {
  id: string;
  projectId: string;
  sequenceNumber: number;
  title: string;
  description: string;
  deliverables?: string | null;
  amountPkr: string | number;
  status: MilestoneStatus;
  paymentStatus?: DirectPaymentStatus;
  revisionCount: number;
  maxRevisions: number;
  expectedEndDate?: string | null;
  fundedAt?: string | null;
  submittedAt?: string | null;
  approvedAt?: string | null;
  submissions?: Array<{
    id: string;
    notes: string;
    photoUrls: string[];
    createdAt: string;
  }>;
  revisions?: Array<{
    id: string;
    explanation: string;
    requiredCorrections: string;
    createdAt: string;
  }>;
}

export interface OrderDetail {
  id: string;
  orderRef?: string | null;
  jobId: string;
  agreedAmountPkr: string | number;
  platformCommissionPkr: string | number;
  contractTerms?: string | null;
  scopeOfWork?: string | null;
  orderStatus: string;
  paymentStatus?: DirectPaymentStatus;
  createdAt: string;
  completedAt?: string | null;
  job?: { id: string; title: string; city?: string; area?: string };
  customer?: { id: string; user: { id: string; fullName: string; city?: string } };
  worker?: { id: string; verificationStatus?: string; user: { id: string; fullName: string; city?: string } };
  milestones: ProjectMilestone[];
  disputes?: Array<{ id: string; type: string; status: string; summary: string; createdAt: string }>;
  payments?: Array<{
    id: string;
    milestoneId?: string | null;
    amountPkr: string | number;
    method: string;
    status: string;
    receiptNumber?: string | null;
    createdAt: string;
  }>;
}

export interface WorkerWallet {
  totalEarnedPkr: string | number;
  pendingEarningsPkr: string | number;
  availableBalancePkr: string | number;
  withdrawnAmountPkr: string | number;
  platformCommissionTotalPkr: string | number;
}

export interface WithdrawalRequest {
  id: string;
  amountPkr: string | number;
  method: 'EASYPAISA' | 'JAZZCASH';
  accountTitle: string;
  accountNumberMasked: string;
  status: string;
  providerRef?: string | null;
  requestedAt: string;
}

export interface ConversationItem {
  id: string;
  jobId: string;
  updatedAt: string;
  job: {
    id: string;
    title: string;
    customer: { user: { id: string; fullName: string } };
  };
  messages: Array<{
    id: string;
    body: string;
    createdAt: string;
    senderId: string;
  }>;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  imageUrl?: string | null;
  isRead: boolean;
  createdAt: string;
  sender?: { id: string; fullName: string };
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  metadata?: { deepLink?: string } | null;
  createdAt: string;
}
