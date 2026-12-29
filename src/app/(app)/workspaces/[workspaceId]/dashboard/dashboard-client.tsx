'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  BriefcaseBusiness,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Handshake,
  RefreshCw,
  Users,
  Activity as ActivityIcon,
} from 'lucide-react';

import { apiRequest } from '@/lib/api-client';

type CurrencyTotal = {
  currency: string;
  amount: string;
  dealCount?: number;
};

type DashboardTask = {
  id: number;
  title: string;
  status: string;
  priority: string;
  dueDate: string | null;
  lead: { id: number; name: string } | null;
  deal: { id: number; name: string } | null;
};

type PipelineStage = {
  id: number;
  name: string;
  color: string | null;
  position: number;
  pipeline: {
    id: number;
    name: string;
  };
  dealCount: number;
  valueByCurrency: CurrencyTotal[];
};

type ActivityEntity = {
  id: number;
  name?: string;
  title?: string;
};

type DashboardActivity = {
  id: number;
  type: string;
  content: string;
  createdByType: string;
  createdById: string;
  createdAt: string;
  leads: { lead: ActivityEntity }[];
  companies: { company: ActivityEntity }[];
  deals: { deal: ActivityEntity }[];
  tasks: { task: ActivityEntity }[];
};

type DashboardData = {
  generatedAt: string;
  metrics: {
    totalLeads: number;
    totalDeals: number;
    pipelineValue: CurrencyTotal[];
    completedTasksThisMonth: number;
  };
  tasks: {
    overdueCount: number;
    upcoming: DashboardTask[];
  };
  pipeline: PipelineStage[];
  recentActivities: DashboardActivity[];
};

type DashboardResponse = {
  data: DashboardData;
};

function formatCurrency(amount: string, currency: string) {
  const numericAmount = Number(amount);

  if (!Number.isFinite(numericAmount)) return amount;

  if (currency === 'UNSPECIFIED') {
    return numericAmount.toLocaleString();
  }

  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(numericAmount);
  } catch {
    return `${currency} ${numericAmount.toLocaleString()}`;
  }
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(date));
}

function formatDateTime(date: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(date));
}

function getGreeting() {
  const hour = new Date().getHours();

  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getActivityEntity(activity: DashboardActivity) {
  const lead = activity.leads[0]?.lead;
  if (lead) return lead.name;

  const company = activity.companies[0]?.company;
  if (company) return company.name;

  const deal = activity.deals[0]?.deal;
  if (deal) return deal.name;

  const task = activity.tasks[0]?.task;
  if (task) return task.title;

  return null;
}

function DashboardLoading() {
  return (
    <div className="animate-pulse space-y-8">
      <div className="space-y-2">
        <div className="h-4 w-40 rounded bg-gray-200" />
        <div className="h-8 w-64 rounded bg-gray-200" />
        <div className="h-4 w-72 rounded bg-gray-200" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-32 rounded-xl border border-gray-200 bg-white" />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="h-72 rounded-xl border border-gray-200 bg-white xl:col-span-2" />
        <div className="h-72 rounded-xl border border-gray-200 bg-white" />
      </div>

      <div className="h-64 rounded-xl border border-gray-200 bg-white" />
    </div>
  );
}

export function DashboardClient({ workspaceId }: { workspaceId: string }) {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (isActive: () => boolean = () => true) => {
      setLoading(true);
      setError(null);

      try {
        const response = await apiRequest<DashboardResponse>(
          `/workspaces/${encodeURIComponent(workspaceId)}/dashboard`,
        );

        if (!isActive()) return;

        setDashboard(response.data);
      } catch (err) {
        if (!isActive()) return;

        setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      } finally {
        if (isActive()) {
          setLoading(false);
        }
      }
    },
    [workspaceId],
  );

  useEffect(() => {
    let active = true;

    void loadDashboard(() => active);

    return () => {
      active = false;
    };
  }, [loadDashboard]);

  if (loading && !dashboard) {
    return <DashboardLoading />;
  }

  if (error && !dashboard) {
    return (
      <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
        <AlertCircle className="mx-auto size-8 text-red-500" />
        <h2 className="mt-3 font-semibold text-gray-900">Unable to load dashboard</h2>
        <p className="mt-1 text-sm text-gray-500">{error}</p>
        <button
          onClick={() => void loadDashboard()}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
        >
          <RefreshCw className="size-4" />
          Try again
        </button>
      </div>
    );
  }

  if (!dashboard) return null;

  const stats = [
    {
      label: 'Total leads',
      value: dashboard.metrics.totalLeads.toLocaleString(),
      icon: Users,
    },
    {
      label: 'Total deals',
      value: dashboard.metrics.totalDeals.toLocaleString(),
      icon: Handshake,
    },
    {
      label: 'Pipeline value',
      value:
        dashboard.metrics.pipelineValue.length === 0
          ? '—'
          : dashboard.metrics.pipelineValue.length === 1
            ? formatCurrency(dashboard.metrics.pipelineValue[0].amount, dashboard.metrics.pipelineValue[0].currency)
            : 'Multiple currencies',
      icon: BriefcaseBusiness,
    },
    {
      label: 'Tasks completed',
      value: dashboard.metrics.completedTasksThisMonth.toLocaleString(),
      icon: CheckCircle2,
    },
  ];

  const groupedPipelines = dashboard.pipeline.reduce<{ id: number; name: string; stages: PipelineStage[] }[]>(
    (groups, stage) => {
      let group = groups.find((item) => item.id === stage.pipeline.id);

      if (!group) {
        group = {
          id: stage.pipeline.id,
          name: stage.pipeline.name,
          stages: [],
        };
        groups.push(group);
      }

      group.stages.push(stage);
      return groups;
    },
    [],
  );

  const maxStageCount = Math.max(1, ...dashboard.pipeline.map((stage) => stage.dealCount));

  const dateLabel = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

  return (
    <div className="space-y-8">
      {/* Page heading */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm text-gray-500">{dateLabel}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-gray-900">{getGreeting()}</h1>
          <p className="mt-1 text-sm text-gray-500">Here&apos;s what&apos;s happening with your workspace today.</p>
        </div>

        <Link
          href={`/workspaces/${workspaceId}/leads`}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-700"
        >
          <Users className="size-4" />
          View leads
        </Link>
      </div>

      {error && (
        <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-sm text-amber-800">{error} Showing the last successfully loaded data.</p>
          <button onClick={() => void loadDashboard()} className="text-sm font-medium text-amber-800 hover:underline">
            Retry
          </button>
        </div>
      )}

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;

          return (
            <div key={stat.label} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-gray-500">{stat.label}</p>
                <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                  <Icon className="size-[18px]" />
                </div>
              </div>

              <p className="mt-4 text-2xl font-semibold tracking-tight text-gray-900 tabular-nums">{stat.value}</p>
              {stat.label === 'Tasks completed' && <p className="mt-1 text-xs text-gray-400">This month</p>}
            </div>
          );
        })}
      </div>

      {/* Main content */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Pipeline */}
        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm xl:col-span-2">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Pipeline overview</h2>
            <p className="mt-1 text-sm text-gray-500">Deals grouped by pipeline stage</p>
          </div>

          {groupedPipelines.length === 0 ? (
            <div className="py-14 text-center">
              <BriefcaseBusiness className="mx-auto size-8 text-gray-300" />
              <p className="mt-3 text-sm font-medium text-gray-700">No pipeline data yet</p>
              <p className="mt-1 text-xs text-gray-400">Create a pipeline and add deals to see them here.</p>
            </div>
          ) : (
            <div className="mt-7 space-y-8">
              {groupedPipelines.map((pipeline) => (
                <div key={pipeline.id}>
                  <h3 className="mb-4 text-sm font-semibold text-gray-800">{pipeline.name}</h3>

                  <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
                    {pipeline.stages.map((stage) => (
                      <div key={stage.id}>
                        <p className="truncate text-sm text-gray-500">{stage.name}</p>
                        <p className="mt-2 text-2xl font-semibold text-gray-900">{stage.dealCount}</p>
                        <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${(stage.dealCount / maxStageCount) * 100}%`,
                              backgroundColor: stage.color || '#10b981',
                            }}
                          />
                        </div>

                        {stage.valueByCurrency.length > 0 && (
                          <div className="mt-2 space-y-1">
                            {stage.valueByCurrency.map((item) => (
                              <p key={item.currency} className="text-xs text-gray-500 tabular-nums">
                                {formatCurrency(item.amount, item.currency)}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-8 rounded-lg bg-gray-50 p-4">
            <p className="text-sm font-medium text-gray-900">Total pipeline value</p>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {dashboard.metrics.pipelineValue.length === 0 ? (
                <p className="text-sm text-gray-500">No deal value recorded yet.</p>
              ) : (
                dashboard.metrics.pipelineValue.map((item) => (
                  <p key={item.currency} className="text-lg font-semibold text-gray-900 tabular-nums">
                    {formatCurrency(item.amount, item.currency)}
                  </p>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Tasks */}
        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-gray-900">Tasks</h2>
              <p className="mt-1 text-sm text-gray-500">Your pending work</p>
            </div>
            <Link
              href={`/workspaces/${workspaceId}/tasks`}
              className="text-sm font-medium text-emerald-700 hover:text-emerald-800"
            >
              View all
            </Link>
          </div>

          <div className="mt-4 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2">
            <Clock3 className="size-4 text-red-600" />
            <span className="text-sm text-red-700">
              <strong>{dashboard.tasks.overdueCount}</strong> overdue
            </span>
          </div>

          <h3 className="mt-5 text-xs font-semibold tracking-wide text-gray-400 uppercase">Upcoming</h3>

          {dashboard.tasks.upcoming.length === 0 ? (
            <div className="py-8 text-center">
              <CalendarClock className="mx-auto size-7 text-gray-300" />
              <p className="mt-2 text-sm text-gray-500">No upcoming tasks</p>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {dashboard.tasks.upcoming.map((task) => (
                <div key={task.id} className="border-l-2 border-emerald-500 py-1 pl-3">
                  <p className="text-sm font-medium text-gray-800">{task.title}</p>
                  <p className="mt-1 text-xs text-gray-500">{task.lead?.name || task.deal?.name || 'Workspace task'}</p>
                  {task.dueDate && <p className="mt-1 text-xs text-gray-400">{formatDateTime(task.dueDate)}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Recent activity */}
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Recent activity</h2>
            <p className="mt-1 text-sm text-gray-500">Latest updates across your workspace</p>
          </div>
          <ActivityIcon className="size-5 text-gray-400" />
        </div>

        {dashboard.recentActivities.length === 0 ? (
          <div className="py-12 text-center">
            <ActivityIcon className="mx-auto size-8 text-gray-300" />
            <p className="mt-3 text-sm font-medium text-gray-700">No activity yet</p>
            <p className="mt-1 text-xs text-gray-400">Your workspace activity will appear here.</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {dashboard.recentActivities.map((activity) => {
              const entity = getActivityEntity(activity);

              return (
                <div key={activity.id} className="flex gap-3 px-5 py-4">
                  <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-500">
                    <ActivityIcon className="size-4" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-gray-800">{activity.content}</p>
                    {entity && <p className="mt-1 text-xs text-gray-500">Related to {entity}</p>}
                    <p className="mt-1 text-xs text-gray-400">
                      {activity.createdByType} · {formatDateTime(activity.createdAt)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="flex justify-end">
        <p className="text-xs text-gray-400">Last updated {formatDate(dashboard.generatedAt)}</p>
      </div>
    </div>
  );
}
