import { Suspense } from 'react';
import { DashboardClient } from './dashboard-client';

type DashboardPageProps = {
  params: Promise<{
    workspaceId: string;
  }>;
};

async function DashboardContent({ params }: DashboardPageProps) {
  const { workspaceId } = await params;

  return <DashboardClient workspaceId={workspaceId} />;
}

function DashboardFallback() {
  return (
    <div className="animate-pulse space-y-8">
      <div className="h-8 w-64 rounded bg-gray-200" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-32 rounded-xl border border-gray-200 bg-white" />
        ))}
      </div>
      <div className="h-72 rounded-xl border border-gray-200 bg-white" />
    </div>
  );
}

export default function DashboardPage({ params }: DashboardPageProps) {
  return (
    <Suspense fallback={<DashboardFallback />}>
      <DashboardContent params={params} />
    </Suspense>
  );
}
