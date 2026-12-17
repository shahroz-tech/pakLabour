-- PakLabour Migration 0002: Supabase PostgreSQL Row-Level Security (RLS) hardening.
-- PakLabour mobile and web clients authenticate exclusively through Express JWTs,
-- and Express connects via Prisma using the database owner / service role (which bypasses RLS).
-- Enabling RLS on all tables with zero permissive policies for Supabase's `anon` and
-- `authenticated` PostgREST roles ensures that even if Supabase Data API / PostgREST is
-- exposed on the project, unauthenticated or direct Supabase client calls cannot read or
-- mutate users, messages, payment details, device tokens, or private files.

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'User',
    'CustomerProfile',
    'WorkerProfile',
    'Category',
    'Skill',
    'WorkerSkill',
    'Job',
    'JobSkill',
    'Bid',
    'Project',
    'ProjectUpdate',
    'Conversation',
    'ConversationParticipant',
    'Message',
    'FileAsset',
    'Payment',
    'PaymentAuditLog',
    'Review',
    'SentimentAnalysis',
    'Notification',
    'DeviceToken',
    'WorkerPaymentMethod',
    'DirectPayment',
    'DirectPaymentAuditLog',
    'Role',
    'Permission',
    'RolePermission',
    'AdminProfile',
    'AdminInvitation',
    'AdminSession',
    'MobileSession',
    'PasswordResetToken',
    'LoginAttempt',
    'WorkerVerification',
    'ModerationRecord',
    'AdminNote',
    'Report',
    'Dispute',
    'DisputeNote',
    'SupportTicket',
    'TicketMessage',
    'CmsContent',
    'PlatformSetting',
    'FeatureFlag',
    'ScheduledReport',
    'AuditLog',
    'ProposalMilestone',
    'ProjectMilestone',
    'MilestoneSubmission',
    'MilestoneRevision',
    'WorkerWallet',
    'LedgerEntry',
    'WithdrawalRequest',
    'SavedWorker',
    'SavedJob'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    END IF;
  END LOOP;
END $$;

