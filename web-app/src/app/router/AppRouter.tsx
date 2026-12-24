import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { PortalLayout } from '@/app/layouts/PortalLayout';
import { PublicLayout } from '@/app/layouts/PublicLayout';
import { ForgotPasswordPage } from '@/features/authentication/ForgotPasswordPage';
import { LoginPage } from '@/features/authentication/LoginPage';
import { RegisterPage } from '@/features/authentication/RegisterPage';
import { ChatPage } from '@/features/chat/ChatPage';
import { CustomerDashboardPage } from '@/features/customer/CustomerDashboardPage';
import { CustomerProjectsPage } from '@/features/customer/CustomerProjectsPage';
import { JobBidsComparisonPage } from '@/features/customer/JobBidsComparisonPage';
import { PostJobWizardPage } from '@/features/customer/PostJobWizardPage';
import { BrowseJobsPage } from '@/features/jobs/BrowseJobsPage';
import { JobDetailPage } from '@/features/jobs/JobDetailPage';
import { OrderDetailMilestonesPage } from '@/features/milestones/OrderDetailMilestonesPage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { MilestoneCheckoutPage } from '@/features/payments/MilestoneCheckoutPage';
import { ProfileSettingsPage } from '@/features/profile/ProfileSettingsPage';
import { LandingPage } from '@/features/public/LandingPage';
import { DeleteAccountPage } from '@/features/public/DeleteAccountPage';
import {
  AboutPage,
  CategoriesPage,
  ContactPage,
  FaqHelpPage,
  HowItWorksPage,
  PrivacyPage,
  TermsPage
} from '@/features/public/PublicInfoPages';
import { SubmitReviewPage } from '@/features/reviews/SubmitReviewPage';
import { SubmitProposalPage } from '@/features/worker/SubmitProposalPage';
import { WorkerBidsPage } from '@/features/worker/WorkerBidsPage';
import { WorkerDashboardPage } from '@/features/worker/WorkerDashboardPage';
import { WorkerEarningsPage } from '@/features/worker/WorkerEarningsPage';
import { WorkerOrdersPage } from '@/features/worker/WorkerOrdersPage';
import { BrowseWorkersPage } from '@/features/workers/BrowseWorkersPage';
import { WorkerProfilePage } from '@/features/workers/WorkerProfilePage';
import { useAuthStore } from '@/stores/authStore';

function RequireAuth() {
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function RequireRole({ role }: { role: 'CUSTOMER' | 'WORKER' }) {
  const user = useAuthStore((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  const current = user.activeRole ?? user.accountType;
  if (current !== role) {
    return <Navigate to={current === 'WORKER' ? '/worker/dashboard' : '/customer/dashboard'} replace />;
  }
  return <Outlet />;
}

export function AppRouter() {
  return (
    <Routes>
      {/* Public Website & Shared Discovery Routes */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="/categories" element={<CategoriesPage />} />
        <Route path="/faq" element={<FaqHelpPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/delete-account" element={<DeleteAccountPage />} />
        <Route path="/workers" element={<BrowseWorkersPage />} />
        <Route path="/workers/:id" element={<WorkerProfilePage />} />
        <Route path="/jobs" element={<BrowseJobsPage />} />
        <Route path="/jobs/:id" element={<JobDetailPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      </Route>

      {/* Authenticated Customer & Worker Portal Routes */}
      <Route element={<RequireAuth />}>
        <Route element={<PortalLayout />}>
          <Route element={<RequireRole role="CUSTOMER" />}>
            <Route path="/customer/dashboard" element={<CustomerDashboardPage />} />
            <Route path="/customer/post-job" element={<PostJobWizardPage />} />
            <Route path="/customer/projects" element={<CustomerProjectsPage />} />
            <Route path="/customer/jobs/:jobId/bids" element={<JobBidsComparisonPage />} />
          </Route>

          <Route element={<RequireRole role="WORKER" />}>
            <Route path="/worker/dashboard" element={<WorkerDashboardPage />} />
            <Route path="/worker/jobs/:jobId/propose" element={<SubmitProposalPage />} />
            <Route path="/worker/bids" element={<WorkerBidsPage />} />
            <Route path="/worker/orders" element={<WorkerOrdersPage />} />
            <Route path="/worker/earnings" element={<WorkerEarningsPage />} />
          </Route>

          <Route path="/orders/:orderId" element={<OrderDetailMilestonesPage />} />
          <Route path="/orders/:orderId/review" element={<SubmitReviewPage />} />
          <Route path="/payments/milestone/:milestoneId" element={<MilestoneCheckoutPage />} />
          <Route path="/messages" element={<ChatPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/profile" element={<ProfileSettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
