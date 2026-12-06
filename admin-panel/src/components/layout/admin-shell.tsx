'use client';

import type { ReactNode } from 'react';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';

export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="flex-1 p-4 lg:p-6">{children}</main>
        <footer className="border-t bg-card px-6 py-3 text-xs text-muted-foreground">
          Pak-Labour Administration Console — Shared Marketplace Operations
        </footer>
      </div>
    </div>
  );
}
