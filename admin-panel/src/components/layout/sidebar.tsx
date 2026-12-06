'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { HardHat, X } from 'lucide-react';
import { SIDEBAR_NAVIGATION } from '@/config/navigation';
import { hasPermission } from '@/lib/permissions/rbac';
import { cn } from '@/lib/utils/cn';
import { useAuthStore } from '@/stores/auth-store';
import { useUiStore } from '@/stores/ui-store';

export function Sidebar() {
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);
  const { sidebarCollapsed, mobileMenuOpen, setMobileMenuOpen } = useUiStore();

  const visibleSections = SIDEBAR_NAVIGATION.map((section) => ({
    ...section,
    items: section.items.filter((item) => hasPermission(user, item.permission))
  })).filter((section) => section.items.length > 0);

  const navContent = (
    <div className="flex h-full flex-col bg-card">
      <div className="flex h-14 items-center justify-between border-b px-4">
        <Link href="/dashboard" className="flex items-center gap-2.5 font-semibold text-foreground">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <HardHat className="h-4 w-4" />
          </span>
          {!sidebarCollapsed ? (
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-tight">Pak-Labour</div>
              <div className="text-[11px] font-normal text-muted-foreground">Admin Console</div>
            </div>
          ) : null}
        </Link>
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label="Sidebar Navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {visibleSections.map((section) => (
          <div key={section.title}>
            {!sidebarCollapsed ? (
              <div className="mb-1.5 px-2.5 text-[11px] font-semibold tracking-wider text-muted-foreground">
                {section.title}
              </div>
            ) : null}
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={cn(
                        'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                        active
                          ? 'bg-accent text-accent-foreground'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!sidebarCollapsed ? <span className="truncate">{item.label}</span> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <>
      <aside
        className={cn(
          'hidden shrink-0 border-r bg-card transition-all duration-200 lg:block',
          sidebarCollapsed ? 'w-16' : 'w-64'
        )}
      >
        {navContent}
      </aside>

      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-64 border-r bg-card shadow-xl">{navContent}</aside>
        </div>
      ) : null}
    </>
  );
}
