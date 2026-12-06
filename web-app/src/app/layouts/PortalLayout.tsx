import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Bell,
  Briefcase,
  ClipboardList,
  Globe,
  Hammer,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  PlusCircle,
  Search,
  UserCircle,
  Wallet,
  X
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { applyDocumentLanguage } from '@/locales/i18n';
import { authService, commsService } from '@/services/apiServices';
import { useAuthStore } from '@/stores/authStore';

export function PortalLayout() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, language, setActiveRole, setLanguage, clearSession } = useAuthStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [switching, setSwitching] = useState(false);

  const isWorker = user?.activeRole === 'WORKER';

  const { data: notifications = [] } = useQuery({
    queryKey: ['notifications'],
    queryFn: commsService.getNotifications,
    enabled: Boolean(user),
    refetchInterval: 45_000
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const customerNav = [
    { to: '/customer/dashboard', label: t('dashboard'), icon: LayoutDashboard },
    { to: '/customer/post-job', label: t('postJob'), icon: PlusCircle },
    { to: '/customer/projects', label: t('myProjects'), icon: ClipboardList },
    { to: '/workers', label: t('findWorkers'), icon: Search },
    { to: '/messages', label: t('messages'), icon: MessageSquare },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/profile', label: t('profile'), icon: UserCircle }
  ];

  const workerNav = [
    { to: '/worker/dashboard', label: t('dashboard'), icon: LayoutDashboard },
    { to: '/jobs', label: t('findJobs'), icon: Search },
    { to: '/worker/bids', label: 'My Sent Prices', icon: Briefcase },
    { to: '/worker/orders', label: t('myOrders'), icon: ClipboardList },
    { to: '/worker/earnings', label: t('earnings'), icon: Wallet },
    { to: '/messages', label: t('messages'), icon: MessageSquare },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/profile', label: t('profile'), icon: UserCircle }
  ];

  const navItems = isWorker ? workerNav : customerNav;

  const handleSwitchRole = async () => {
    if (!user || switching) return;
    setSwitching(true);
    try {
      const target = isWorker ? 'CUSTOMER' : 'WORKER';
      await authService.switchRole(target);
      setActiveRole(target);
      navigate(target === 'WORKER' ? '/worker/dashboard' : '/customer/dashboard');
    } finally {
      setSwitching(false);
    }
  };

  const handleLogout = async () => {
    try {
      await authService.logout();
    } catch {
      // Clear local session regardless of network response
    }
    clearSession();
    navigate('/login');
  };

  const toggleLanguage = () => {
    const next = language === 'ur' ? 'en' : 'ur';
    setLanguage(next);
    applyDocumentLanguage(next);
  };

  const renderLinks = () => (
    <nav className="space-y-1">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex min-h-[44px] items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                isActive ? 'bg-navy text-white' : 'text-slate-700 hover:bg-slate-100'
              }`
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-3 px-4 py-3 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((p) => !p)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 lg:hidden"
              aria-label="Toggle portal sidebar"
            >
              {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Link to="/" className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy text-amber-400">
                <Hammer className="h-5 w-5" />
              </span>
              <span className="text-lg font-extrabold text-navy">{t('appName')}</span>
            </Link>
            <span className="hidden rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900 sm:inline-flex">
              {isWorker ? 'Worker Mode' : 'Customer Mode'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleSwitchRole} disabled={switching}>
              <ArrowLeftRight className="h-4 w-4" />
              <span className="hidden sm:inline">
                {isWorker ? t('switchToCustomer') : t('switchToWorker')}
              </span>
            </Button>

            <Link
              to="/notifications"
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </Link>

            <Button variant="ghost" size="sm" onClick={toggleLanguage}>
              <Globe className="h-4 w-4" />
              <span>{language === 'ur' ? 'EN' : 'اردو'}</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-6 px-4 py-6 lg:px-6">
        <aside className="hidden w-64 shrink-0 lg:block">
          <div className="sticky top-20 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-4 border-b border-slate-100 pb-3">
              <p className="text-sm font-bold text-slate-900">{user?.fullName}</p>
              <p className="text-xs text-slate-500">{user?.city || 'Pakistan'}</p>
            </div>
            {renderLinks()}
            <div className="mt-4 border-t border-slate-100 pt-3">
              <Button variant="ghost" className="w-full justify-start text-red-700 hover:bg-red-50" onClick={handleLogout}>
                <LogOut className="h-4 w-4" />
                <span>{t('logout')}</span>
              </Button>
            </div>
          </div>
        </aside>

        {sidebarOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div className="w-72 bg-white p-4 shadow-xl">
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <p className="text-sm font-bold text-slate-900">{user?.fullName}</p>
                  <p className="text-xs text-slate-500">{isWorker ? 'Worker Mode' : 'Customer Mode'}</p>
                </div>
                <button type="button" onClick={() => setSidebarOpen(false)} aria-label="Close drawer">
                  <X className="h-5 w-5" />
                </button>
              </div>
              {renderLinks()}
              <div className="mt-4 border-t border-slate-100 pt-3">
                <Button variant="ghost" className="w-full justify-start text-red-700" onClick={handleLogout}>
                  <LogOut className="h-4 w-4" />
                  <span>{t('logout')}</span>
                </Button>
              </div>
            </div>
            <div className="flex-1 bg-slate-900/50" onClick={() => setSidebarOpen(false)} />
          </div>
        )}

        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
