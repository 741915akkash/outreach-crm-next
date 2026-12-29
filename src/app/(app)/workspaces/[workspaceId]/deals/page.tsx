'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { Search, MoreHorizontal } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

import { DataTable, dataTableFeatures } from '@/components/ui/data-table/data-table';
import { apiRequest } from '@/lib/api-client';
import { useRegisterAppHeaderAction } from '@/components/layout/app-header-action-context';
import { AddDealModal } from '@/components/deals/add-deal-modal';
import { StageDropdown, type StageOption } from '@/components/shared/stage-dropdown';

type DealApiItem = {
  id: number;
  name: string;
  value: string | number | null;
  currency: string | null;
  expectedCloseDate: string | null;
  createdAt: string;
  updatedAt: string;
  company: {
    id: number;
    name: string;
  } | null;
  pipeline: {
    id: number;
    name: string;
  };
  stage: {
    id: number;
    name: string;
    color: string | null;
    position: number;
  };
  leads: {
    isPrimary: boolean;
    lead: {
      id: number;
      name: string;
      email: string | null;
    };
  }[];
};

type DealsResponse = {
  data: DealApiItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasPreviousPage: boolean;
    hasNextPage: boolean;
  };
};

type PipelineOption = {
  id: number;
  name: string;
  stages: StageOption[];
};

type PipelinesResponse = {
  data: PipelineOption[];
};

type Deal = {
  id: number;
  name: string;
  company: string;
  contact: string;
  additionalContacts: number;
  stage: string;
  stageColor: string | null;
  stageId: number;
  pipeline: string;
  pipelineId: number;
  value: string;
  expectedCloseDate: string;
  createdAt: string;
};

function formatCurrency(value: string | number | null, currency: string | null) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }

  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return '—';
  }

  if (!currency || !/^[A-Za-z]{3}$/.test(currency)) {
    return `${amount.toLocaleString()}${currency ? ` ${currency}` : ''}`;
  }

  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toLocaleString()} ${currency}`;
  }
}

function formatDate(value: string | null) {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

function getDealContact(deal: DealApiItem) {
  const primaryLead = deal.leads.find((item) => item.isPrimary);
  const lead = primaryLead?.lead ?? deal.leads[0]?.lead;

  return {
    name: lead?.name ?? '—',
    additionalContacts: Math.max(deal.leads.length - 1, 0),
  };
}

export default function DealsPage() {
  const params = useParams<{ workspaceId: string }>();
  const workspaceId = params.workspaceId;

  const [deals, setDeals] = useState<Deal[]>([]);
  const [pipelines, setPipelines] = useState<PipelineOption[]>([]);
  const [updatingDealId, setUpdatingDealId] = useState<number | null>(null);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [activeMenu, setActiveMenu] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isAddDealOpen, setIsAddDealOpen] = useState(false);
  const [selectedDeal, setSelectedDeal] = useState<Deal | null>(null);

  const handleAddDeal = useCallback(() => {
    setSelectedDeal(null);
    setIsAddDealOpen(true);
  }, []);

  const handleEditDeal = useCallback((deal: Deal) => {
    setActiveMenu(null);
    setIsAddDealOpen(false);
    setSelectedDeal(deal);
  }, []);

  const handleCloseModal = useCallback(() => {
    setIsAddDealOpen(false);
    setSelectedDeal(null);
  }, []);

  useRegisterAppHeaderAction(handleAddDeal);

  const loadDeals = useCallback(
    async (isActive: () => boolean = () => true) => {
      setLoading(true);
      setError(null);

      try {
        const response = await apiRequest<DealsResponse>(
          `/workspaces/${encodeURIComponent(workspaceId)}/deals?page=1&limit=100&sortBy=createdAt&sortOrder=desc`,
        );

        if (!isActive()) return;

        const mappedDeals: Deal[] = response.data.map((deal) => {
          const contact = getDealContact(deal);

          return {
            id: deal.id,
            name: deal.name,
            company: deal.company?.name ?? '—',
            contact: contact.name,
            additionalContacts: contact.additionalContacts,
            stage: deal.stage.name,
            stageColor: deal.stage.color,
            stageId: deal.stage.id,
            pipeline: deal.pipeline.name,
            pipelineId: deal.pipeline.id,
            value: formatCurrency(deal.value, deal.currency),
            expectedCloseDate: formatDate(deal.expectedCloseDate),
            createdAt: deal.createdAt,
          };
        });

        setDeals(mappedDeals);
        setTotal(response.pagination.total);
      } catch (err) {
        if (!isActive()) return;

        setError(err instanceof Error ? err.message : 'Unable to load deals.');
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

    void loadDeals(() => active);

    return () => {
      active = false;
    };
  }, [loadDeals]);

  useEffect(() => {
    let active = true;

    async function loadPipelines() {
      try {
        const response = await apiRequest<PipelinesResponse>(
          `/workspaces/${encodeURIComponent(workspaceId)}/pipelines?page=1&limit=100&sortBy=name&sortOrder=asc`,
        );

        if (active) {
          setPipelines(response.data);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load pipelines.');
        }
      }
    }

    void loadPipelines();

    return () => {
      active = false;
    };
  }, [workspaceId]);

  const handleStageChange = useCallback(
    async (dealId: number, stageId: number) => {
      const deal = deals.find((item) => item.id === dealId);

      if (!deal || deal.stageId === stageId) return;

      const pipeline = pipelines.find((item) => item.id === deal.pipelineId);
      const nextStage = pipeline?.stages.find((item) => item.id === stageId);

      if (!nextStage) return;

      setUpdatingDealId(dealId);
      setError(null);

      setDeals((current) =>
        current.map((item) =>
          item.id === dealId
            ? {
                ...item,
                stage: nextStage.name,
                stageId: nextStage.id,
                stageColor: nextStage.color,
              }
            : item,
        ),
      );

      try {
        await apiRequest<{ data: DealApiItem }>(`/workspaces/${encodeURIComponent(workspaceId)}/deals/${dealId}`, {
          method: 'PATCH',
          body: { stageId: String(stageId) },
        });
      } catch (err) {
        setDeals((current) => current.map((item) => (item.id === dealId ? deal : item)));

        setError(err instanceof Error ? err.message : 'Unable to update deal stage.');
      } finally {
        setUpdatingDealId(null);
      }
    },
    [deals, pipelines, workspaceId],
  );

  const stages = useMemo(() => {
    const uniqueStages = new Map<number, string>();

    deals.forEach((deal) => {
      uniqueStages.set(deal.stageId, `${deal.pipeline} — ${deal.stage}`);
    });

    return Array.from(uniqueStages.entries()).map(([id, label]) => ({
      id,
      label,
    }));
  }, [deals]);

  const filteredDeals = useMemo(() => {
    const searchTerm = search.trim().toLowerCase();

    return deals.filter((deal) => {
      const matchesSearch =
        !searchTerm ||
        deal.name.toLowerCase().includes(searchTerm) ||
        deal.company.toLowerCase().includes(searchTerm) ||
        deal.contact.toLowerCase().includes(searchTerm) ||
        deal.pipeline.toLowerCase().includes(searchTerm) ||
        deal.stage.toLowerCase().includes(searchTerm);

      const matchesStage = stageFilter === 'all' || deal.stageId === Number(stageFilter);

      return matchesSearch && matchesStage;
    });
  }, [deals, search, stageFilter]);

  const columns: ColumnDef<typeof dataTableFeatures, Deal>[] = [
    {
      accessorKey: 'name',
      header: 'Deal',
      enableSorting: true,
      cell: ({ row }) => {
        const deal = row.original;

        return (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleEditDeal(deal)}
              className="cursor-pointer text-left text-sm font-medium text-gray-900"
            >
              {deal.name}
            </button>
          </div>
        );
      },
    },
    {
      accessorKey: 'company',
      header: 'Company',
      enableSorting: true,
    },
    {
      accessorKey: 'contact',
      header: 'Contact',
      enableSorting: true,
      cell: ({ row }) => (
        <div>
          <span className="text-sm text-gray-700">{row.original.contact}</span>
          {row.original.additionalContacts > 0 && (
            <span className="ml-1 text-xs text-gray-400">+{row.original.additionalContacts}</span>
          )}
        </div>
      ),
    },
    {
      accessorKey: 'pipeline',
      header: 'Pipeline',
      enableSorting: true,
    },
    {
      accessorKey: 'stage',
      header: 'Stage',
      enableSorting: true,
      cell: ({ row }) => {
        const deal = row.original;

        const pipelineStages = pipelines.find((pipeline) => pipeline.id === deal.pipelineId)?.stages ?? [];

        if (pipelineStages.length === 0) {
          return (
            <span
              className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium"
              style={
                deal.stageColor
                  ? {
                      backgroundColor: `${deal.stageColor}18`,
                      color: deal.stageColor,
                    }
                  : {
                      backgroundColor: '#f3f4f6',
                      color: '#374151',
                    }
              }
            >
              {deal.stage}
            </span>
          );
        }

        return (
          <StageDropdown
            value={deal.stageId}
            options={pipelineStages}
            onChange={(stageId) => handleStageChange(deal.id, stageId)}
            disabled={updatingDealId === deal.id}
          />
        );
      },
    },
    {
      accessorKey: 'value',
      header: 'Value',
      enableSorting: false,
      cell: ({ row }) => <span className="text-sm font-medium text-gray-900 tabular-nums">{row.original.value}</span>,
    },
    {
      accessorKey: 'expectedCloseDate',
      header: 'Expected close',
      enableSorting: false,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => {
        const deal = row.original;

        return (
          <div className="relative">
            <button
              type="button"
              aria-label={`Actions for ${deal.name}`}
              onClick={() => setActiveMenu(activeMenu === deal.id ? null : deal.id)}
              className="rounded-lg p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
            >
              <MoreHorizontal className="size-4" />
            </button>

            {activeMenu === deal.id && (
              <div className="absolute top-10 right-8 z-10 w-36 rounded-lg border border-gray-200 bg-white p-1 text-left shadow-lg">
                <button
                  type="button"
                  onClick={() => setActiveMenu(null)}
                  className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                >
                  View deal
                </button>

                <button
                  type="button"
                  onClick={() => handleEditDeal(deal)}
                  className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                >
                  Edit deal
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
        <div className="w-full min-w-0">
          <DataTable
            data={filteredDeals}
            columns={columns}
            loading={loading}
            emptyMessage={
              search || stageFilter !== 'all'
                ? 'No deals match your search or stage filter.'
                : 'No deals yet. Create a deal to get started.'
            }
          >
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search deals..."
                className="h-9 w-full rounded-lg border border-gray-200 bg-white pr-3 pl-9 text-sm text-gray-900 transition outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 sm:w-64"
              />
            </div>

            <select
              value={stageFilter}
              onChange={(event) => setStageFilter(event.target.value)}
              className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 transition outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            >
              <option value="all">All stages</option>
              {stages.map((stage) => (
                <option key={stage.id} value={stage.id}>
                  {stage.label}
                </option>
              ))}
            </select>
          </DataTable>

          {!loading && !error && (
            <div className="border-t border-gray-100 px-4 py-3 text-xs text-gray-500">
              Showing {filteredDeals.length} of {total} deals
              {total > deals.length && (
                <span className="ml-1">· Only the first {deals.length} records are loaded.</span>
              )}
            </div>
          )}

          {error && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-red-100 bg-red-50 px-4 py-3">
              <p className="text-sm text-red-700">{error}</p>
              <button
                type="button"
                onClick={() => void loadDeals()}
                className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
              >
                Retry
              </button>
            </div>
          )}
        </div>
      </section>

      <AddDealModal
        open={isAddDealOpen || selectedDeal !== null}
        onClose={handleCloseModal}
        workspaceId={workspaceId}
        editId={selectedDeal?.id ?? null}
        onSuccess={() => {
          handleCloseModal();
          void loadDeals();
        }}
      />
    </div>
  );
}
