'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { Search, Filter, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react';

import { apiRequest } from '@/lib/api-client';

type ActivityType =
  | 'NOTE'
  | 'EMAIL'
  | 'CALL'
  | 'MEETING'
  | 'LINKEDIN'
  | 'SEQUENCE_ASSIGNED'
  | 'SEQUENCE_UNASSIGNED'
  | 'SEQUENCE_STEP_COMPLETED'
  | 'CREATED'
  | 'UPDATED'
  | 'DELETED'
  | 'STAGE_CHANGED'
  | 'COMPLETED';

type ActivityActorType = 'USER' | 'AGENT' | 'INTEGRATION' | 'SYSTEM';

type ActivityRelationship = {
  id: number;
  name?: string;
  title?: string;
};

type ActivityChange = {
  field: string;
  label: string;
  oldValue: unknown;
  newValue: unknown;
};

type ActivityMetadata = {
  entity?: {
    type?: 'LEAD' | 'COMPANY' | 'DEAL' | 'TASK';
    id?: number;
    name?: string;
  };
  changes?: ActivityChange[];
};

type Activity = {
  id: number;
  type: ActivityType;
  content: string;
  createdByType: ActivityActorType;
  createdById: string;
  createdByName: string | null;
  createdAt: string;
  metadata?: ActivityMetadata | null;
  relationships: {
    leads: ActivityRelationship[];
    companies: ActivityRelationship[];
    deals: ActivityRelationship[];
    tasks: ActivityRelationship[];
  };
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
};

type ActivitiesResponse = {
  data: Activity[];
  pagination: Pagination;
};

const activityConfig: Record<ActivityType, { label: string }> = {
  CALL: { label: 'Call' },
  EMAIL: { label: 'Email' },
  MEETING: { label: 'Meeting' },
  NOTE: { label: 'Note' },
  LINKEDIN: { label: 'LinkedIn' },
  SEQUENCE_ASSIGNED: { label: 'Sequence assigned' },
  SEQUENCE_UNASSIGNED: { label: 'Sequence unassigned' },
  SEQUENCE_STEP_COMPLETED: { label: 'Sequence step completed' },
  CREATED: { label: 'Created' },
  UPDATED: { label: 'Updated' },
  DELETED: { label: 'Deleted' },
  STAGE_CHANGED: { label: 'Stage changed' },
  COMPLETED: { label: 'Completed' },
};

const activityTypes = Object.keys(activityConfig) as ActivityType[];

function formatActor(activity: Activity) {
  switch (activity.createdByType) {
    case 'USER':
      return activity.createdByName ?? 'Workspace user';
    case 'AGENT':
      return 'AI agent';
    case 'INTEGRATION':
      return 'Integration';
    case 'SYSTEM':
      return 'System';
  }
}

function formatTime(dateString: string) {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(dateString));
}

function getDateKey(dateString: string) {
  const date = new Date(dateString);

  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function formatDateHeading(dateString: string) {
  const date = new Date(dateString);
  const today = new Date();
  const yesterday = new Date();

  yesterday.setDate(yesterday.getDate() - 1);

  if (getDateKey(dateString) === getDateKey(today.toISOString())) {
    return 'Today';
  }

  if (getDateKey(dateString) === getDateKey(yesterday.toISOString())) {
    return 'Yesterday';
  }

  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  }).format(date);
}

function getActivityBadgeStyle(type: ActivityType) {
  switch (type) {
    case 'CREATED':
      return 'bg-emerald-50 text-emerald-700';
    case 'UPDATED':
      return 'bg-blue-50 text-blue-700';
    case 'DELETED':
      return 'bg-rose-50 text-rose-700';
    case 'STAGE_CHANGED':
      return 'bg-violet-50 text-violet-700';
    case 'COMPLETED':
      return 'bg-emerald-50 text-emerald-700';
    default:
      return 'bg-gray-100 text-gray-700';
  }
}

function formatChangeValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }

  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  if (typeof value === 'number' || typeof value === 'string') {
    return String(value);
  }

  if (Array.isArray(value)) {
    return value.map(formatChangeValue).join(', ');
  }

  return String(value);
}

function getEntityName(activity: Activity): string | null {
  const metadataName = activity.metadata?.entity?.name?.trim();

  if (metadataName) {
    return metadataName;
  }

  // Fallback for older activities without normalized metadata.
  const relationships = activity.relationships;

  return (
    relationships.leads[0]?.name ??
    relationships.companies[0]?.name ??
    relationships.deals[0]?.name ??
    relationships.tasks[0]?.title ??
    null
  );
}

function ActivityBody({ activity }: { activity: Activity }) {
  const entityName = getEntityName(activity);
  const rawChanges: unknown = activity.metadata?.changes;

  const changes = Array.isArray(rawChanges)
    ? rawChanges.filter(
        (change): change is ActivityChange =>
          change !== null &&
          typeof change === 'object' &&
          !Array.isArray(change) &&
          typeof change.field === 'string' &&
          typeof change.label === 'string',
      )
    : [];

  // Created activities: show the activity description only.
  if (activity.type === 'CREATED') {
    return <p className="mt-3 text-sm leading-relaxed text-gray-700">{activity.content}</p>;
  }

  // Updated activities: preserve the existing changes layout.
  if (changes.length === 0) {
    return (
      <>
        <p className="mt-3 text-sm leading-relaxed text-gray-700">{activity.content}</p>

        {entityName && (
          <div className="mt-4 rounded-lg bg-gray-50 px-4 py-3">
            <p className="text-sm font-medium text-gray-800">{entityName}</p>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="mt-4 rounded-lg bg-gray-50 p-4">
      {entityName && <p className="mb-4 text-sm font-semibold text-gray-900">{entityName}</p>}

      <p className="mb-3 text-xs font-semibold tracking-wide text-gray-500 uppercase">Changes</p>

      <div className="space-y-4">
        {changes.map((change, index) => (
          <div key={`${change.field}-${index}`}>
            <p className="text-xs font-medium text-gray-500">{change.label}</p>

            <p className="mt-1 text-sm break-words text-gray-800">
              <span>{formatChangeValue(change.oldValue)}</span>
              <span className="mx-2 text-gray-400">→</span>
              <span className="font-medium">{formatChangeValue(change.newValue)}</span>
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ActivitiesPage() {
  const params = useParams<{ workspaceId: string }>();
  const workspaceId = params.workspaceId;

  const [activities, setActivities] = useState<Activity[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<ActivityType | 'ALL'>('ALL');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const loadActivities = useCallback(
    async (isActive: () => boolean = () => true) => {
      setLoading(true);
      setError(null);

      try {
        const query = new URLSearchParams({
          page: String(page),
          limit: '25',
          sortOrder: 'desc',
        });

        if (search.trim()) {
          query.set('search', search.trim());
        }

        if (typeFilter !== 'ALL') {
          query.set('type', typeFilter);
        }

        const result = await apiRequest<ActivitiesResponse>(
          `/workspaces/${encodeURIComponent(workspaceId)}/activities?${query.toString()}`,
        );

        if (!isActive()) return;

        setActivities(result.data);
        setPagination(result.pagination);
      } catch (err) {
        if (!isActive()) return;

        setError(err instanceof Error ? err.message : 'Unable to load activities.');
      } finally {
        if (isActive()) {
          setLoading(false);
        }
      }
    },
    [workspaceId, page, search, typeFilter, reloadKey],
  );

  useEffect(() => {
    let active = true;

    void loadActivities(() => active);

    return () => {
      active = false;
    };
  }, [loadActivities]);

  useEffect(() => {
    setPage(1);
  }, [search, typeFilter]);

  const groupedActivities = useMemo(() => {
    return activities.reduce<Record<string, Activity[]>>((groups, activity) => {
      const key = getDateKey(activity.createdAt);

      if (!groups[key]) {
        groups[key] = [];
      }

      groups[key].push(activity);

      return groups;
    }, {});
  }, [activities]);

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-gray-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h2 className="font-semibold text-gray-900">Activity timeline</h2>

            <p className="mt-1 text-xs text-gray-500">
              {pagination
                ? `${activities.length} shown · ${pagination.total} total activities`
                : 'Workspace activity history'}
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400" />

              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search activities..."
                className="h-9 w-full rounded-lg border border-gray-200 bg-white pr-3 pl-9 text-sm text-gray-900 transition outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 sm:w-64"
              />
            </div>

            <div className="relative">
              <Filter className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400" />

              <select
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value as ActivityType | 'ALL')}
                className="h-9 w-full appearance-none rounded-lg border border-gray-200 bg-white pr-8 pl-9 text-sm text-gray-700 transition outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 sm:w-52"
              >
                <option value="ALL">All activities</option>

                {activityTypes.map((type) => (
                  <option key={type} value={type}>
                    {activityConfig[type].label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-7">
          {loading ? (
            <div className="py-16 text-center">
              <div className="mx-auto size-6 animate-spin rounded-full border-2 border-gray-200 border-t-emerald-600" />
              <p className="mt-3 text-sm text-gray-500">Loading activities...</p>
            </div>
          ) : error ? (
            <div className="py-16 text-center">
              <p className="text-sm font-medium text-red-600">Unable to load activities</p>
              <p className="mt-1 text-xs text-gray-500">{error}</p>

              <button
                type="button"
                onClick={() => setReloadKey((value) => value + 1)}
                className="mt-4 inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
              >
                <RefreshCw className="size-4" />
                Try again
              </button>
            </div>
          ) : activities.length > 0 ? (
            <div className="mx-auto w-full max-w-2xl space-y-8">
              {Object.entries(groupedActivities).map(([dateKey, items]) => (
                <section key={dateKey}>
                  <div className="mb-5 flex items-center gap-3">
                    <h3 className="text-sm font-semibold text-gray-900">{formatDateHeading(items[0].createdAt)}</h3>

                    <div className="h-px flex-1 bg-gray-100" />

                    <span className="text-xs text-gray-400">
                      {items.length} {items.length === 1 ? 'activity' : 'activities'}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {items.map((activity) => (
                      <article
                        key={activity.id}
                        className="rounded-xl border border-gray-200 bg-white p-4 transition hover:border-gray-300 hover:shadow-sm sm:p-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                            <span className="font-semibold text-gray-900 tabular-nums">
                              {formatTime(activity.createdAt)}
                            </span>

                            <span className="text-gray-300">·</span>

                            <span className="font-medium text-gray-700">{formatActor(activity)}</span>
                          </div>

                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide ${getActivityBadgeStyle(activity.type)}`}
                          >
                            {activity.type.replaceAll('_', ' ')}
                          </span>
                        </div>

                        <ActivityBody activity={activity} />
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="py-16 text-center">
              <p className="text-sm font-medium text-gray-700">No activities found</p>

              <p className="mt-1 text-xs text-gray-500">
                {search || typeFilter !== 'ALL'
                  ? 'Try adjusting your search or activity filter.'
                  : 'Activities will appear here as you use your CRM.'}
              </p>
            </div>
          )}

          {!loading && !error && pagination && pagination.totalPages > 1 && (
            <div className="mt-8 flex items-center justify-between border-t border-gray-100 pt-5">
              <p className="text-xs text-gray-500">
                Page {pagination.page} of {pagination.totalPages}
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!pagination.hasPreviousPage}
                  onClick={() => setPage((current) => current - 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="size-4" />
                  Previous
                </button>

                <button
                  type="button"
                  disabled={!pagination.hasNextPage}
                  onClick={() => setPage((current) => current + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="size-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
