import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  ClipboardCheck,
  CreditCard,
  FileCheck2,
  FileText,
  FolderKanban,
  Gavel,
  HardHat,
  HeartPulse,
  HelpCircle,
  LayoutDashboard,
  Layers,
  MapPin,
  Plug,
  Receipt,
  Scale,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  UserCheck,
  Users,
  Wrench
} from 'lucide-react';

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  permission?: string;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

export const SIDEBAR_NAVIGATION: NavSection[] = [
  {
    title: 'OVERVIEW',
    items: [
      { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, permission: 'dashboard.view' },
      { label: 'Analytics', href: '/analytics', icon: BarChart3, permission: 'analytics.view' }
    ]
  },
  {
    title: 'MARKETPLACE',
    items: [
      { label: 'Users', href: '/users', icon: Users, permission: 'users.view' },
      { label: 'Workers', href: '/workers', icon: HardHat, permission: 'workers.view' },
      { label: 'Customers', href: '/customers', icon: UserCheck, permission: 'customers.view' },
      { label: 'Jobs', href: '/jobs', icon: Briefcase, permission: 'jobs.view' },
      { label: 'Categories', href: '/categories', icon: Layers, permission: 'categories.view' },
      { label: 'Skills', href: '/skills', icon: Wrench, permission: 'skills.view' },
      { label: 'Bids', href: '/bids', icon: Gavel, permission: 'bids.view' },
      { label: 'Projects', href: '/projects', icon: FolderKanban, permission: 'projects.view' },
      { label: 'Contracts', href: '/contracts', icon: FileCheck2, permission: 'contracts.view' }
    ]
  },
  {
    title: 'FINANCE',
    items: [
      { label: 'Payments', href: '/payments', icon: CreditCard, permission: 'payments.view' },
      { label: 'Direct Payments (P2P)', href: '/transactions', icon: Receipt, permission: 'payments.view' }
    ]
  },
  {
    title: 'TRUST AND SAFETY',
    items: [
      { label: 'Reviews', href: '/reviews', icon: Star, permission: 'reviews.view' },
      { label: 'Reports', href: '/reports', icon: AlertTriangle, permission: 'reports.view' },
      { label: 'Disputes', href: '/disputes', icon: Scale, permission: 'disputes.view' }
    ]
  },
  {
    title: 'INTELLIGENCE',
    items: [
      { label: 'Recommendations', href: '/recommendations', icon: Sparkles, permission: 'recommendations.view' },
      { label: 'Sentiment Analysis', href: '/sentiment-analysis', icon: Activity, permission: 'nlp.view' },
      { label: 'Geographic Analytics', href: '/analytics/geographic', icon: MapPin, permission: 'analytics.view' }
    ]
  },
  {
    title: 'COMMUNICATION',
    items: [
      { label: 'Notifications', href: '/notifications', icon: Bell, permission: 'notifications.view' },
      { label: 'Support Tickets', href: '/support', icon: HelpCircle, permission: 'support.view' },
      { label: 'CMS / Content', href: '/content', icon: FileText, permission: 'content.view' }
    ]
  },
  {
    title: 'ADMINISTRATION',
    items: [
      { label: 'Staff', href: '/staff', icon: Building2, permission: 'staff.view' },
      { label: 'Roles & Permissions', href: '/roles', icon: ShieldCheck, permission: 'roles.view' },
      { label: 'Audit Logs', href: '/audit-logs', icon: ClipboardCheck, permission: 'audit_logs.view' },
      { label: 'System Health', href: '/system-health', icon: HeartPulse, permission: 'system_health.view' },
      { label: 'Credentials & Integrations', href: '/integrations', icon: Plug, permission: 'integrations.view' },
      { label: 'System Settings', href: '/system-settings', icon: Settings, permission: 'settings.view' }
    ]
  }
];
