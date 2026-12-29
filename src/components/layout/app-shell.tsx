'use client';

import { useState, Suspense } from 'react';
import { usePathname } from 'next/navigation';

import { AppHeader } from '@/components/layout/app-header';
import { AppSidebar } from '@/components/layout/app-sidebar';
import { AppHeaderActionProvider } from '@/components/layout/app-header-action-context';

type AppShellProps = {
  children: React.ReactNode;
  workspaceId: string;
};

type PageHeaderProps = {
  onMenuClick: () => void;
  onAction?: () => void;
};

function PageHeader({ onMenuClick, onAction }: PageHeaderProps) {
  const pathname = usePathname();

  let pageTitle = 'Dashboard';
  let actionLabel: string | undefined;

  switch (true) {
    case pathname.endsWith('/leads'):
      pageTitle = 'Leads';
      actionLabel = 'Add lead';
      break;

    case pathname.endsWith('/companies'):
      pageTitle = 'Companies';
      actionLabel = 'Add company';
      break;

    case pathname.endsWith('/deals'):
      pageTitle = 'Deals';
      actionLabel = 'Add deal';
      break;

    case pathname.endsWith('/tasks'):
      pageTitle = 'Tasks';
      actionLabel = 'Add task';
      break;

    case pathname.endsWith('/activities'):
      pageTitle = 'Activities';
      break;
  }

  return <AppHeader onMenuClick={onMenuClick} title={pageTitle} onAction={onAction} actionLabel={actionLabel} />;
}

export function AppShell({ children, workspaceId }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [headerAction, setHeaderAction] = useState<(() => void) | undefined>();

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="min-h-screen sm:pl-[250px]">
        {/* Desktop sidebar */}
        <div className="fixed inset-y-0 left-0 z-40 hidden w-[250px] sm:block">
          <Suspense fallback={null}>
            <AppSidebar workspaceId={workspaceId} />
          </Suspense>
        </div>

        {/* Mobile sidebar drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 sm:hidden">
            {/* Backdrop */}
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={() => setMobileOpen(false)}
              className="absolute inset-0 bg-black/40"
            />

            {/* Drawer */}
            <div className="absolute inset-y-0 left-0">
              <Suspense fallback={null}>
                <AppSidebar workspaceId={workspaceId} onNavigate={() => setMobileOpen(false)} />
              </Suspense>
            </div>
          </div>
        )}

        {/* Main content */}
        <AppHeaderActionProvider setAction={setHeaderAction}>
          <div className="flex min-w-0 flex-1 flex-col">
            <Suspense fallback={<AppHeader onMenuClick={() => setMobileOpen(true)} title="Dashboard" />}>
              <PageHeader onMenuClick={() => setMobileOpen(true)} onAction={headerAction} />
            </Suspense>

            <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
              <div className="mx-auto w-full max-w-[1600px] min-w-0">{children}</div>
            </main>
          </div>
        </AppHeaderActionProvider>
      </div>
    </div>
  );
}
