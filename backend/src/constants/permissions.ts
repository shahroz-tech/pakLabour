export interface PermissionDefinition {
  key: string;
  module: string;
  description: string;
}

export const PERMISSIONS: PermissionDefinition[] = [
  { key: 'dashboard.view', module: 'overview', description: 'View executive dashboard KPIs and widgets' },
  { key: 'analytics.view', module: 'analytics', description: 'View platform and geographic analytics' },
  { key: 'analytics.export', module: 'analytics', description: 'Export analytical reports' },

  { key: 'users.view', module: 'users', description: 'View platform user accounts' },
  { key: 'users.create', module: 'users', description: 'Create user accounts' },
  { key: 'users.update', module: 'users', description: 'Update permitted user profile fields' },
  { key: 'users.suspend', module: 'users', description: 'Suspend, restrict, or reactivate users' },
  { key: 'users.delete', module: 'users', description: 'Deactivate or soft-delete user accounts' },
  { key: 'users.export', module: 'users', description: 'Export user directory records' },

  { key: 'workers.view', module: 'workers', description: 'View construction worker profiles' },
  { key: 'workers.verify', module: 'workers', description: 'Approve or reject worker verification documents' },
  { key: 'workers.moderate', module: 'workers', description: 'Moderate and flag worker accounts' },

  { key: 'customers.view', module: 'customers', description: 'View customer profiles and job history' },
  { key: 'customers.moderate', module: 'customers', description: 'Moderate and update customer accounts' },

  { key: 'jobs.view', module: 'jobs', description: 'View all posted jobs' },
  { key: 'jobs.moderate', module: 'jobs', description: 'Flag, hide, remove, restore, or close jobs' },

  { key: 'categories.view', module: 'categories', description: 'View job categories' },
  { key: 'categories.manage', module: 'categories', description: 'Create, update, reorder, and import categories' },
  { key: 'skills.view', module: 'skills', description: 'View worker skills' },
  { key: 'skills.manage', module: 'skills', description: 'Create, update, map, and import skills' },

  { key: 'bids.view', module: 'bids', description: 'Monitor submitted bids' },
  { key: 'bids.intervene', module: 'bids', description: 'Perform audited exceptional bid intervention' },

  { key: 'projects.view', module: 'projects', description: 'View active and completed projects' },
  { key: 'projects.manage', module: 'projects', description: 'Update or intervene in project lifecycle' },
  { key: 'contracts.view', module: 'contracts', description: 'View project contract records' },

  { key: 'payments.view', module: 'payments', description: 'View payments and transaction history' },
  { key: 'payments.manage', module: 'payments', description: 'Record cash payments and verify statuses' },
  { key: 'payments.refund', module: 'payments', description: 'Process authorized payment refunds' },
  { key: 'payments.export', module: 'payments', description: 'Export financial transaction reports' },

  { key: 'reviews.view', module: 'reviews', description: 'View customer reviews and ratings' },
  { key: 'reviews.moderate', module: 'reviews', description: 'Hide or restore policy-violating reviews' },

  { key: 'reports.view', module: 'reports', description: 'View user and content reports' },
  { key: 'reports.manage', module: 'reports', description: 'Assign, investigate, and resolve reports' },

  { key: 'disputes.view', module: 'disputes', description: 'View project and payment disputes' },
  { key: 'disputes.manage', module: 'disputes', description: 'Investigate and record dispute outcomes' },

  { key: 'recommendations.view', module: 'intelligence', description: 'View worker recommendation analytics' },
  { key: 'nlp.view', module: 'intelligence', description: 'View NLP sentiment analysis insights' },
  { key: 'nlp.reprocess', module: 'intelligence', description: 'Trigger NLP sentiment reprocessing jobs' },

  { key: 'notifications.view', module: 'communication', description: 'View notification history and templates' },
  { key: 'notifications.send', module: 'communication', description: 'Send bulk system notifications' },

  { key: 'support.view', module: 'support', description: 'View customer support tickets' },
  { key: 'support.manage', module: 'support', description: 'Assign, reply to, and resolve support tickets' },

  { key: 'content.view', module: 'content', description: 'View CMS content, FAQs, and policies' },
  { key: 'content.manage', module: 'content', description: 'Publish and manage CMS entries' },

  { key: 'staff.view', module: 'administration', description: 'View administrative staff accounts' },
  { key: 'staff.manage', module: 'administration', description: 'Invite, update, and deactivate staff' },
  { key: 'roles.view', module: 'administration', description: 'View administrative roles' },
  { key: 'roles.manage', module: 'administration', description: 'Create roles and configure permissions' },
  { key: 'permissions.view', module: 'administration', description: 'View granular permission definitions' },

  { key: 'audit_logs.view', module: 'security', description: 'View immutable audit logs and security alerts' },
  { key: 'audit_logs.export', module: 'security', description: 'Export audit logs' },

  { key: 'settings.view', module: 'settings', description: 'View system configuration' },
  { key: 'settings.manage', module: 'settings', description: 'Modify system settings and maintenance mode' },
  { key: 'integrations.view', module: 'settings', description: 'View third-party integration status' },
  { key: 'integrations.manage', module: 'settings', description: 'Configure third-party integrations' },
  { key: 'system_health.view', module: 'settings', description: 'View infrastructure and queue health' },
  { key: 'feature_flags.manage', module: 'settings', description: 'Toggle backend-enforced feature flags' }
];

export interface DefaultRoleDefinition {
  name: string;
  slug: string;
  description: string;
  permissions: string[];
}

const ALL_KEYS = PERMISSIONS.map((p) => p.key);

export const DEFAULT_ROLES: DefaultRoleDefinition[] = [
  {
    name: 'Super Admin',
    slug: 'super-admin',
    description: 'Full platform governance, RBAC administration, security settings, and system control.',
    permissions: ALL_KEYS
  },
  {
    name: 'Admin',
    slug: 'admin',
    description: 'General platform administration across marketplace, moderation, support, and non-super staff.',
    permissions: ALL_KEYS.filter(
      (k) =>
        ![
          'roles.manage',
          'settings.manage',
          'integrations.manage',
          'feature_flags.manage',
          'payments.refund'
        ].includes(k)
    )
  },
  {
    name: 'Operations Manager',
    slug: 'operations-manager',
    description: 'Manages worker verification, jobs, categories, skills, bids, projects, and disputes.',
    permissions: [
      'dashboard.view',
      'analytics.view',
      'analytics.export',
      'users.view',
      'users.update',
      'users.suspend',
      'workers.view',
      'workers.verify',
      'workers.moderate',
      'customers.view',
      'customers.moderate',
      'jobs.view',
      'jobs.moderate',
      'categories.view',
      'categories.manage',
      'skills.view',
      'skills.manage',
      'bids.view',
      'bids.intervene',
      'projects.view',
      'projects.manage',
      'contracts.view',
      'reviews.view',
      'reports.view',
      'reports.manage',
      'disputes.view',
      'disputes.manage',
      'recommendations.view',
      'nlp.view',
      'notifications.view',
      'notifications.send',
      'support.view',
      'system_health.view'
    ]
  },
  {
    name: 'Customer Support Agent',
    slug: 'customer-support-agent',
    description: 'Handles support tickets, user inquiries, and report triage.',
    permissions: [
      'dashboard.view',
      'analytics.view',
      'users.view',
      'workers.view',
      'customers.view',
      'jobs.view',
      'bids.view',
      'projects.view',
      'contracts.view',
      'reviews.view',
      'reports.view',
      'reports.manage',
      'disputes.view',
      'notifications.view',
      'support.view',
      'support.manage'
    ]
  },
  {
    name: 'Content Moderator',
    slug: 'content-moderator',
    description: 'Moderates job postings, reviews, reported content, and CMS entries.',
    permissions: [
      'dashboard.view',
      'analytics.view',
      'users.view',
      'workers.view',
      'customers.view',
      'jobs.view',
      'jobs.moderate',
      'reviews.view',
      'reviews.moderate',
      'reports.view',
      'reports.manage',
      'disputes.view',
      'nlp.view',
      'recommendations.view',
      'content.view',
      'content.manage',
      'notifications.view'
    ]
  },
  {
    name: 'Finance Manager',
    slug: 'finance-manager',
    description: 'Manages payments, transactions, cash recording, refunds, and financial reports.',
    permissions: [
      'dashboard.view',
      'analytics.view',
      'analytics.export',
      'users.view',
      'bids.view',
      'projects.view',
      'contracts.view',
      'payments.view',
      'payments.manage',
      'payments.refund',
      'payments.export',
      'reports.view',
      'disputes.view',
      'disputes.manage'
    ]
  },
  {
    name: 'Analyst',
    slug: 'analyst',
    description: 'Read-only analytical access across executive KPIs, marketplace trends, and NLP insights.',
    permissions: [
      'dashboard.view',
      'analytics.view',
      'analytics.export',
      'jobs.view',
      'bids.view',
      'projects.view',
      'contracts.view',
      'reviews.view',
      'recommendations.view',
      'nlp.view'
    ]
  }
];
