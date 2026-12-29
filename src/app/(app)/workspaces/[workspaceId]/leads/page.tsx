'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { Search, MoreHorizontal, Mail, Phone, AlertCircle, RefreshCw, Loader2, ChevronDown } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

import { DataTable } from '@/components/ui/data-table/data-table';
import { dataTableFeatures } from '@/components/ui/data-table/data-table';
import { apiRequest } from '@/lib/api-client';
import { useRegisterAppHeaderAction } from '@/components/layout/app-header-action-context';
import { AddLeadModal } from '@/components/leads/add-lead-modal';
import { StageDropdown } from '@/components/shared/stage-dropdown';

type PipelineStage = {
  id: number;
  name: string;
  position: number;
  color: string | null;
};

type Pipeline = {
  id: number;
  name: string;
  stages: PipelineStage[];
};

type PipelinesResponse = {
  data: Pipeline[];
};

type Lead = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  createdAt: string;
  company: {
    id: number;
    name: string;
  } | null;
  pipeline: {
    id: number;
    name: string;
  } | null;
  stage: {
    id: number;
    name: string;
    color: string | null;
    position: number;
  } | null;
  source: {
    id: number;
    name: string;
  } | null;
};

type LeadsResponse = {
  data: Lead[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasPreviousPage: boolean;
    hasNextPage: boolean;
  };
};

function formatDate(date: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  }).format(new Date(date));
}

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

export default function LeadsPage() {
  const params = useParams<{ workspaceId: string }>();
  const workspaceId = params.workspaceId;

  const [leads, setLeads] = useState<Lead[]>([]);
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('All');
  const [activeMenu, setActiveMenu] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAddLeadOpen, setIsAddLeadOpen] = useState(false);
  const [updatingLeadId, setUpdatingLeadId] = useState<number | null>(null);

  const handleAddLead = useCallback(() => {
    setIsAddLeadOpen(true);
  }, []);

  useRegisterAppHeaderAction(handleAddLead);

  const loadLeads = useCallback(
    async (isActive: () => boolean = () => true) => {
      setLoading(true);
      setError(null);

      try {
        const response = await apiRequest<LeadsResponse>(
          `/workspaces/${encodeURIComponent(workspaceId)}/leads?page=1&limit=100&sortBy=createdAt&sortOrder=desc`,
        );

        if (!isActive()) return;

        setLeads(response.data);
        setTotal(response.pagination.total);
      } catch (err) {
        if (!isActive()) return;

        setError(err instanceof Error ? err.message : 'Unable to load leads.');
      } finally {
        if (isActive()) {
          setLoading(false);
        }
      }
    },
    [workspaceId],
  );

  const loadPipelines = useCallback(async () => {
    try {
      const response = await apiRequest<PipelinesResponse>(
        `/workspaces/${encodeURIComponent(workspaceId)}/pipelines?page=1&limit=100&sortBy=name&sortOrder=asc`,
      );

      setPipelines(response.data);
    } catch {
      // Stage dropdowns remain unavailable if pipeline loading fails.
    }
  }, [workspaceId]);

  useEffect(() => {
    let active = true;

    void loadLeads(() => active);
    void loadPipelines();

    return () => {
      active = false;
    };
  }, [loadLeads, loadPipelines]);

  const handleStageChange = async (leadId: number, stageId: number) => {
    const lead = leads.find((item) => item.id === leadId);
    const pipeline = pipelines.find((item) => item.id === lead?.pipeline?.id);
    const nextStage = pipeline?.stages.find((item) => item.id === stageId);

    if (!lead || !nextStage || updatingLeadId !== null || lead.stage?.id === stageId) {
      return;
    }

    const previousStage = lead.stage;

    setUpdatingLeadId(leadId);

    setLeads((current) =>
      current.map((item) =>
        item.id === leadId
          ? {
              ...item,
              stage: nextStage,
            }
          : item,
      ),
    );

    try {
      const response = await apiRequest<{ data: Lead }>(
        `/workspaces/${encodeURIComponent(workspaceId)}/leads/${leadId}`,
        {
          method: 'PATCH',
          body: { stageId: String(stageId) },
        },
      );

      setLeads((current) => current.map((item) => (item.id === leadId ? response.data : item)));
    } catch (err) {
      setLeads((current) => current.map((item) => (item.id === leadId ? { ...item, stage: previousStage } : item)));

      setError(err instanceof Error ? err.message : 'Unable to update lead stage.');
    } finally {
      setUpdatingLeadId(null);
    }
  };

  const stages = useMemo(() => {
    return Array.from(new Set(leads.map((lead) => lead.stage?.name).filter((name): name is string => Boolean(name))));
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const searchTerm = search.trim().toLowerCase();

    return leads.filter((lead) => {
      const matchesSearch =
        !searchTerm ||
        lead.name.toLowerCase().includes(searchTerm) ||
        (lead.email ?? '').toLowerCase().includes(searchTerm) ||
        (lead.phone ?? '').toLowerCase().includes(searchTerm) ||
        (lead.company?.name ?? '').toLowerCase().includes(searchTerm) ||
        (lead.source?.name ?? '').toLowerCase().includes(searchTerm);

      const matchesStage = stageFilter === 'All' || lead.stage?.name === stageFilter;

      return matchesSearch && matchesStage;
    });
  }, [leads, search, stageFilter]);

  const columns: ColumnDef<typeof dataTableFeatures, Lead>[] = [
    {
      accessorKey: 'name',
      header: 'Lead',
      enableSorting: true,
      cell: ({ row }) => {
        const lead = row.original;

        return (
          <div className="flex items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-semibold text-emerald-700">
              {getInitials(lead.name)}
            </div>

            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-900">{lead.name}</p>

              {lead.email && (
                <p className="mt-1 flex items-center gap-1 text-xs text-gray-500">
                  <Mail className="size-3 shrink-0" />
                  <span className="truncate">{lead.email}</span>
                </p>
              )}

              {lead.phone && (
                <p className="mt-1 flex items-center gap-1 text-xs text-gray-400">
                  <Phone className="size-3 shrink-0" />
                  {lead.phone}
                </p>
              )}
            </div>
          </div>
        );
      },
    },
    {
      accessorFn: (row) => row.company?.name ?? '',
      id: 'company',
      header: 'Company',
      enableSorting: true,
      cell: ({ row }) => <p className="text-sm font-medium text-gray-700">{row.original.company?.name ?? '—'}</p>,
    },
    {
      accessorFn: (row) => row.stage?.name ?? '',
      id: 'stage',
      header: 'Stage',
      enableSorting: true,
      cell: ({ row }) => {
        const lead = row.original;
        const stage = lead.stage;

        const pipelineStages = pipelines.find((pipeline) => pipeline.id === lead.pipeline?.id)?.stages ?? [];

        if (!stage || pipelineStages.length === 0) {
          return (
            <span
              className="inline-flex rounded-full px-2.5 py-1 text-xs font-medium"
              style={{
                backgroundColor: stage?.color ? `${stage.color}18` : '#f3f4f6',
                color: stage?.color || '#4b5563',
              }}
            >
              {stage?.name ?? 'Unassigned'}
            </span>
          );
        }

        return (
          <StageDropdown
            value={stage.id}
            options={pipelineStages}
            onChange={(stageId) => handleStageChange(lead.id, stageId)}
            disabled={updatingLeadId === lead.id}
          />
        );
      },
    },
    {
      accessorFn: (row) => row.source?.name ?? '',
      id: 'source',
      header: 'Source',
      enableSorting: true,
      cell: ({ row }) => <span className="text-sm text-gray-600">{row.original.source?.name ?? '—'}</span>,
    },
    {
      accessorKey: 'createdAt',
      header: 'Created',
      enableSorting: true,
      cell: ({ row }) => <span className="text-sm text-gray-500">{formatDate(row.original.createdAt)}</span>,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({ row }) => {
        const lead = row.original;

        return (
          <div className="relative">
            <button
              type="button"
              aria-label={`Actions for ${lead.name}`}
              onClick={() => setActiveMenu(activeMenu === lead.id ? null : lead.id)}
              className="rounded-lg p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
            >
              <MoreHorizontal className="size-4" />
            </button>

            {activeMenu === lead.id && (
              <div className="absolute top-10 right-8 z-10 w-32 rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
                <button
                  type="button"
                  onClick={() => setActiveMenu(null)}
                  className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                >
                  View details
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMenu(null)}
                  className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                >
                  Edit lead
                </button>
              </div>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-100 p-4 sm:p-5">
          <h2 className="font-semibold text-gray-900">All leads</h2>
          <p className="mt-1 text-xs text-gray-500">
            {loading ? 'Loading leads...' : `${filteredLeads.length} shown · ${total} total leads`}
          </p>
        </div>

        {error && (
          <div className="flex items-center justify-between gap-4 border-b border-red-100 bg-red-50 px-5 py-3">
            <div className="flex items-center gap-2 text-sm text-red-700">
              <AlertCircle className="size-4 shrink-0" />
              {error}
            </div>

            <button
              type="button"
              onClick={() => void loadLeads()}
              className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-red-700 hover:underline"
            >
              <RefreshCw className="size-3.5" />
              Retry
            </button>
          </div>
        )}

        <div className="w-full min-w-0">
          <DataTable
            data={filteredLeads}
            columns={columns}
            loading={loading}
            emptyMessage={
              search || stageFilter !== 'All'
                ? 'No leads match your filters'
                : 'No leads yet. Add your first lead to get started.'
            }
            children={
              <>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400" />

                  <input
                    type="text"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search leads..."
                    className="h-10 w-full rounded-lg border border-gray-200 bg-white pr-3 pl-9 text-sm transition outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 sm:w-64"
                  />
                </div>

                <select
                  value={stageFilter}
                  onChange={(event) => setStageFilter(event.target.value)}
                  className="h-10 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="All">All stages</option>
                  {stages.map((stage) => (
                    <option key={stage} value={stage}>
                      {stage}
                    </option>
                  ))}
                </select>
              </>
            }
          />
        </div>

        {total > leads.length && !loading && (
          <p className="border-t border-amber-100 bg-amber-50 px-5 py-2 text-xs text-amber-800">
            Showing the first {leads.length} of {total} leads. Server-side pagination will be needed to browse the
            remaining records.
          </p>
        )}
      </section>

      {/* Add Lead modal */}
      <AddLeadModal
        open={isAddLeadOpen}
        onClose={() => setIsAddLeadOpen(false)}
        workspaceId={workspaceId}
        onSuccess={() => {
          setIsAddLeadOpen(false);
          void loadLeads();
        }}
      />
    </div>
  );
}
