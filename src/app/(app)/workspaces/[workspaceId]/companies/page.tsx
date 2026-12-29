'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { Search, MoreHorizontal, Globe, AlertCircle, RefreshCw } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

import { DataTable, dataTableFeatures } from '@/components/ui/data-table/data-table';
import { apiRequest } from '@/lib/api-client';
import { AddCompanyModal } from '@/components/companies/add-company-modal';
import { useRegisterAppHeaderAction } from '@/components/layout/app-header-action-context';

type Company = {
  id: number;
  name: string;
  website: string | null;
  industry: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  createdAt: string;
  updatedAt: string;
};

type CompaniesResponse = {
  data: Company[];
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

function getLocation(company: Company) {
  return [company.city, company.state, company.country].filter(Boolean).join(', ') || company.address || '—';
}

function formatWebsite(website: string) {
  try {
    return new URL(website).hostname.replace(/^www\./, '');
  } catch {
    return website;
  }
}

export default function CompaniesPage() {
  const params = useParams<{ workspaceId: string }>();
  const workspaceId = params.workspaceId;

  const [companies, setCompanies] = useState<Company[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [industryFilter, setIndustryFilter] = useState('All industries');
  const [activeMenu, setActiveMenu] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isAddCompanyOpen, setIsAddCompanyOpen] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);

  const [customIndustries, setCustomIndustries] = useState<string[]>([]);

  const handleAddCompany = useCallback(() => {
    setSelectedCompany(null);
    setIsAddCompanyOpen(true);
  }, []);

  const handleEditCompany = useCallback((company: Company) => {
    setActiveMenu(null);
    setIsAddCompanyOpen(false);
    setSelectedCompany(company);
  }, []);

  const handleCloseModal = useCallback(() => {
    setIsAddCompanyOpen(false);
    setSelectedCompany(null);
  }, []);

  useRegisterAppHeaderAction(handleAddCompany);

  const loadCompanies = useCallback(
    async (isActive: () => boolean = () => true) => {
      setLoading(true);
      setError(null);

      try {
        const response = await apiRequest<CompaniesResponse>(
          `/workspaces/${encodeURIComponent(workspaceId)}/companies?page=1&limit=100&sortBy=createdAt&sortOrder=desc`,
        );

        if (!isActive()) return;

        setCompanies(response.data);
        setTotal(response.pagination.total);
      } catch (err) {
        if (!isActive()) return;

        setError(err instanceof Error ? err.message : 'Unable to load companies.');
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

    void loadCompanies(() => active);

    return () => {
      active = false;
    };
  }, [loadCompanies]);

  const industries = useMemo(() => {
    return Array.from(
      new Set([
        ...companies.map((company) => company.industry).filter((industry): industry is string => Boolean(industry)),
        ...customIndustries,
      ]),
    ).sort((a, b) => a.localeCompare(b));
  }, [companies, customIndustries]);

  const filteredCompanies = useMemo(() => {
    const searchTerm = search.trim().toLowerCase();

    return companies.filter((company) => {
      const location = getLocation(company);

      const matchesSearch =
        !searchTerm ||
        company.name.toLowerCase().includes(searchTerm) ||
        (company.website ?? '').toLowerCase().includes(searchTerm) ||
        (company.industry ?? '').toLowerCase().includes(searchTerm) ||
        location.toLowerCase().includes(searchTerm) ||
        (company.address ?? '').toLowerCase().includes(searchTerm);

      const matchesIndustry = industryFilter === 'All industries' || company.industry === industryFilter;

      return matchesSearch && matchesIndustry;
    });
  }, [companies, search, industryFilter]);

  const columns: ColumnDef<typeof dataTableFeatures, Company>[] = [
    {
      accessorKey: 'name',
      header: 'Company',
      enableSorting: true,
      cell: ({ row }) => {
        const company = row.original;

        return (
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => handleEditCompany(company)}
              className="cursor-pointer block max-w-full truncate text-left text-sm font-medium text-gray-900"
            >
              {company.name}
            </button>

            {company.website ? (
              <a
                href={company.website}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(event) => event.stopPropagation()}
                className="mt-0.5 inline-flex items-center gap-1 text-xs text-gray-500 transition hover:text-emerald-700"
              >
                <Globe className="size-3" />
                {formatWebsite(company.website)}
              </a>
            ) : (
              <span className="mt-0.5 block text-xs text-gray-400">No website</span>
            )}
          </div>
        );
      },
    },
    {
      accessorFn: (row) => row.industry ?? '',
      id: 'industry',
      header: 'Industry',
      enableSorting: true,
      cell: ({ row }) => <span className="text-sm text-gray-600">{row.original.industry ?? '—'}</span>,
    },
    {
      accessorFn: (row) => getLocation(row),
      id: 'location',
      header: 'Location',
      enableSorting: true,
      cell: ({ row }) => <span className="text-sm text-gray-600">{getLocation(row.original)}</span>,
    },
    {
      accessorKey: 'createdAt',
      header: 'Date added',
      enableSorting: true,
      cell: ({ row }) => <span className="text-sm text-gray-500">{formatDate(row.original.createdAt)}</span>,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => {
        const company = row.original;

        return (
          <div className="relative">
            <button
              type="button"
              aria-label={`Actions for ${company.name}`}
              onClick={() => setActiveMenu(activeMenu === company.id ? null : company.id)}
              className="rounded-lg p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
            >
              <MoreHorizontal className="size-4" />
            </button>

            {activeMenu === company.id && (
              <div className="absolute top-10 right-8 z-10 w-36 rounded-lg border border-gray-200 bg-white p-1 text-left shadow-lg">
                <button
                  type="button"
                  onClick={() => setActiveMenu(null)}
                  className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                >
                  View company
                </button>

                <button
                  type="button"
                  onClick={() => handleEditCompany(company)}
                  className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                >
                  Edit company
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
          <h2 className="font-semibold text-gray-900">All companies</h2>
          <p className="mt-1 text-xs text-gray-500">
            {loading ? 'Loading companies...' : `${filteredCompanies.length} shown · ${total} total companies`}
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
              onClick={() => void loadCompanies()}
              className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-red-700 hover:underline"
            >
              <RefreshCw className="size-3.5" />
              Retry
            </button>
          </div>
        )}

        <div className="w-full min-w-0">
          <DataTable
            data={filteredCompanies}
            columns={columns}
            loading={loading}
            emptyMessage={
              search || industryFilter !== 'All industries'
                ? 'No companies match your search or industry filter'
                : 'No companies yet. Add your first company to get started.'
            }
          >
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400" />

              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search companies..."
                className="h-9 w-full rounded-lg border border-gray-200 bg-white pr-3 pl-9 text-sm text-gray-900 transition outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 sm:w-64"
              />
            </div>

            <select
              value={industryFilter}
              onChange={(event) => setIndustryFilter(event.target.value)}
              className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 transition outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            >
              <option value="All industries">All industries</option>

              {industries.map((industry) => (
                <option key={industry} value={industry}>
                  {industry}
                </option>
              ))}
            </select>
          </DataTable>
        </div>

        {total > companies.length && !loading && (
          <p className="border-t border-amber-100 bg-amber-50 px-5 py-2 text-xs text-amber-800">
            Showing the first {companies.length} of {total} companies. Server-side pagination is needed to browse the
            remaining records.
          </p>
        )}
      </section>

      <AddCompanyModal
        open={isAddCompanyOpen || selectedCompany !== null}
        onClose={handleCloseModal}
        workspaceId={workspaceId}
        editId={selectedCompany?.id ?? null}
        industries={industries}
        onIndustryAdded={(industry) => {
          setCustomIndustries((current) =>
            current.some((item) => item.toLowerCase() === industry.toLowerCase()) ? current : [...current, industry],
          );
        }}
        onSuccess={() => {
          handleCloseModal();
          void loadCompanies();
        }}
      />
    </div>
  );
}
