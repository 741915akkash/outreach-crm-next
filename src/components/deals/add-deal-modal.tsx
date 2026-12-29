'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';

import { Modal } from '@/components/ui/modal/modal';
import { apiRequest } from '@/lib/api-client';
import { createDealFrontendSchema } from '@/lib/schemas/create-deal-frontend.schema';

type PipelineStageOption = {
  id: number;
  name: string;
  position: number;
  color: string | null;
};

type PipelineOption = {
  id: number;
  name: string;
  stages: PipelineStageOption[];
};

type CompanyOption = {
  id: number;
  name: string;
};

type LeadOption = {
  id: number;
  name: string;
  email: string | null;
  company: {
    id: number;
    name: string;
  } | null;
};

type OptionsResponse<T> = {
  data: T[];
};

type DealDetail = {
  id: number;
  name: string;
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
  company: {
    id: number;
    name: string;
  } | null;
  value: string | number | null;
  currency: string | null;
  expectedCloseDate: string | null;
  description: string | null;
  leads: {
    isPrimary: boolean;
    lead: {
      id: number;
      name: string;
      email: string | null;
    };
  }[];
};

type DealDetailResponse = {
  data: DealDetail;
};

type AddDealModalProps = {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  editId?: number | null;
  onSuccess: () => void;
};

type DealFormState = {
  name: string;
  pipelineId: string;
  stageId: string;
  companyId: string;
  value: string;
  currency: string;
  expectedCloseDate: string;
  description: string;
  leadIds: string[];
  primaryLeadId: string;
};

type DealField = keyof DealFormState;

const initialForm: DealFormState = {
  name: '',
  pipelineId: '',
  stageId: '',
  companyId: '',
  value: '',
  currency: '',
  expectedCloseDate: '',
  description: '',
  leadIds: [],
  primaryLeadId: '',
};

export function AddDealModal({ open, onClose, workspaceId, editId = null, onSuccess }: AddDealModalProps) {
  const isEditing = editId !== null;

  const [form, setForm] = useState<DealFormState>(initialForm);

  const [pipelines, setPipelines] = useState<PipelineOption[]>([]);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [leads, setLeads] = useState<LeadOption[]>([]);

  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);

  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [fieldErrors, setFieldErrors] = useState<Partial<Record<DealField, string>>>({});

  const [companySearch, setCompanySearch] = useState('');
  const [showCompanyOptions, setShowCompanyOptions] = useState(false);
  const [leadSearch, setLeadSearch] = useState('');

  const selectedPipeline = pipelines.find((pipeline) => String(pipeline.id) === form.pipelineId);

  const stages = useMemo(() => selectedPipeline?.stages ?? [], [selectedPipeline]);

  const filteredCompanies = useMemo(() => {
    const query = companySearch.trim().toLowerCase();

    if (!query) return companies;

    return companies.filter((company) => company.name.toLowerCase().includes(query));
  }, [companies, companySearch]);

  const companyLeads = useMemo(() => {
    if (!form.companyId) return [];

    const companyId = Number(form.companyId);
    const query = leadSearch.trim().toLowerCase();

    return leads.filter((lead) => {
      if (lead.company?.id !== companyId) return false;

      if (!query) return true;

      return lead.name.toLowerCase().includes(query) || (lead.email?.toLowerCase().includes(query) ?? false);
    });
  }, [leads, form.companyId, leadSearch]);

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();

    async function loadFormData() {
      setForm(initialForm);
      setFieldErrors({});
      setSubmitError(null);
      setOptionsError(null);
      setDetailError(null);
      setCompanySearch('');
      setLeadSearch('');
      setShowCompanyOptions(false);

      setOptionsLoading(true);

      try {
        const [pipelinesResponse, companiesResponse, leadsResponse] = await Promise.all([
          apiRequest<OptionsResponse<PipelineOption>>(
            `/workspaces/${encodeURIComponent(workspaceId)}/pipelines?page=1&limit=100&sortBy=name&sortOrder=asc`,
            { signal: controller.signal },
          ),
          apiRequest<OptionsResponse<CompanyOption>>(
            `/workspaces/${encodeURIComponent(workspaceId)}/companies?page=1&limit=100&sortBy=name&sortOrder=asc`,
            { signal: controller.signal },
          ),
          apiRequest<OptionsResponse<LeadOption>>(
            `/workspaces/${encodeURIComponent(workspaceId)}/leads?page=1&limit=100&sortBy=name&sortOrder=asc`,
            { signal: controller.signal },
          ),
        ]);

        if (controller.signal.aborted) return;

        setPipelines(pipelinesResponse.data);
        setCompanies(companiesResponse.data);
        setLeads(leadsResponse.data);

        if (editId !== null) {
          setDetailLoading(true);

          const response = await apiRequest<DealDetailResponse>(
            `/workspaces/${encodeURIComponent(workspaceId)}/deals/${editId}`,
            { signal: controller.signal },
          );

          if (controller.signal.aborted) return;

          const deal = response.data;

          const leadIds = deal.leads.map((item) => String(item.lead.id));
          const primaryLead = deal.leads.find((item) => item.isPrimary);

          const selectedPipeline = pipelinesResponse.data.find((pipeline) => pipeline.id === deal.pipeline.id);

          const selectedStage = selectedPipeline?.stages.find((stage) => stage.id === deal.stage.id);

          const company = companiesResponse.data.find((item) => item.id === deal.company?.id);

          if (!selectedPipeline || !selectedStage) {
            setDetailError('The deal pipeline or stage could not be found. Refresh the pipeline data and try again.');
            return;
          }

          setForm({
            name: deal.name ?? '',
            pipelineId: String(selectedPipeline.id),
            stageId: String(selectedStage.id),
            companyId: deal.company ? String(deal.company.id) : '',
            value: deal.value != null ? String(deal.value) : '',
            currency: deal.currency ?? '',
            expectedCloseDate: deal.expectedCloseDate ? deal.expectedCloseDate.slice(0, 10) : '',
            description: deal.description ?? '',
            leadIds,
            primaryLeadId: primaryLead ? String(primaryLead.lead.id) : '',
          });

          setCompanySearch(deal.company?.name ?? company?.name ?? '');
        } else {
          const firstPipeline = pipelinesResponse.data[0];

          if (firstPipeline) {
            setForm((current) => ({
              ...current,
              pipelineId: String(firstPipeline.id),
              stageId: firstPipeline.stages[0] ? String(firstPipeline.stages[0].id) : '',
            }));
          }
        }
      } catch (error) {
        if (controller.signal.aborted) return;

        if (editId !== null) {
          setDetailError(error instanceof Error ? error.message : 'Unable to load deal details.');
        } else {
          setOptionsError(error instanceof Error ? error.message : 'Unable to load deal form options.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setOptionsLoading(false);
          setDetailLoading(false);
        }
      }
    }

    void loadFormData();

    return () => controller.abort();
  }, [open, workspaceId, editId]);

  function updateField<K extends DealField>(field: K, value: DealFormState[K]) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));

    setFieldErrors((current) => ({
      ...current,
      [field]: undefined,
    }));

    setSubmitError(null);
  }

  function handlePipelineChange(pipelineId: string) {
    const pipeline = pipelines.find((item) => String(item.id) === pipelineId);

    setForm((current) => ({
      ...current,
      pipelineId,
      stageId: pipeline?.stages[0] ? String(pipeline.stages[0].id) : '',
    }));

    setFieldErrors((current) => ({
      ...current,
      pipelineId: undefined,
      stageId: undefined,
    }));

    setSubmitError(null);
  }

  function handleCompanySelect(company: CompanyOption) {
    setForm((current) => ({
      ...current,
      companyId: String(company.id),
      leadIds: [],
      primaryLeadId: '',
    }));

    setCompanySearch(company.name);
    setLeadSearch('');
    setShowCompanyOptions(false);

    setFieldErrors((current) => ({
      ...current,
      companyId: undefined,
      leadIds: undefined,
      primaryLeadId: undefined,
    }));

    setSubmitError(null);
  }

  function handleCompanyClear() {
    setForm((current) => ({
      ...current,
      companyId: '',
      leadIds: [],
      primaryLeadId: '',
    }));

    setCompanySearch('');
    setLeadSearch('');
    setShowCompanyOptions(false);

    setFieldErrors((current) => ({
      ...current,
      companyId: undefined,
      leadIds: undefined,
      primaryLeadId: undefined,
    }));
  }

  function handleLeadToggle(leadId: string) {
    setForm((current) => {
      const isSelected = current.leadIds.includes(leadId);

      const leadIds = isSelected ? current.leadIds.filter((id) => id !== leadId) : [...current.leadIds, leadId];

      return {
        ...current,
        leadIds,
        primaryLeadId: isSelected
          ? current.primaryLeadId === leadId
            ? ''
            : current.primaryLeadId
          : current.primaryLeadId || leadId,
      };
    });

    setFieldErrors((current) => ({
      ...current,
      leadIds: undefined,
      primaryLeadId: undefined,
    }));
  }

  function handleClose() {
    if (submitting) return;

    setForm(initialForm);
    setFieldErrors({});
    setSubmitError(null);
    setDetailError(null);
    setCompanySearch('');
    setLeadSearch('');
    setShowCompanyOptions(false);

    onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSubmitError(null);
    setFieldErrors({});

    const expectedCloseDate = form.expectedCloseDate
      ? new Date(`${form.expectedCloseDate}T00:00:00.000Z`).toISOString()
      : undefined;

    const validationResult = createDealFrontendSchema.safeParse({
      name: form.name,
      pipelineId: form.pipelineId,
      stageId: form.stageId,
      companyId: form.companyId || undefined,
      value: form.value,
      currency: form.currency,
      expectedCloseDate,
      description: form.description,
      leadIds: form.leadIds,
      primaryLeadIds: form.primaryLeadId ? [form.primaryLeadId] : [],
    });

    if (!validationResult.success) {
      const errors: Partial<Record<DealField, string>> = {};

      for (const issue of validationResult.error.issues) {
        const field = issue.path[0];

        if (typeof field === 'string' && field in form && !errors[field as DealField]) {
          errors[field as DealField] = issue.message;
        }
      }

      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);

    try {
      await apiRequest(
        isEditing
          ? `/workspaces/${encodeURIComponent(workspaceId)}/deals/${editId}`
          : `/workspaces/${encodeURIComponent(workspaceId)}/deals`,
        {
          method: isEditing ? 'PATCH' : 'POST',
          body: validationResult.data,
        },
      );

      setForm(initialForm);
      setFieldErrors({});
      setSubmitError(null);

      onSuccess();
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : isEditing ? 'Unable to update deal.' : 'Unable to create deal.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  function getInputClass(field: DealField, extra = '') {
    return [
      'w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2',
      fieldErrors[field]
        ? 'border-red-500 focus:border-red-500 focus:ring-red-100'
        : 'border-gray-300 focus:border-blue-500 focus:ring-blue-100',
      extra,
    ].join(' ');
  }

  function renderFieldError(field: DealField) {
    const error = fieldErrors[field];

    if (!error) return null;

    return (
      <p id={`deal-${field}-error`} role="alert" className="mt-1.5 text-xs font-medium text-red-600">
        {error}
      </p>
    );
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={isEditing ? 'Edit deal' : 'Add deal'}
      description={
        isEditing ? 'Update the deal details and associated contacts.' : 'Create a new deal in your workspace.'
      }
      size="lg"
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-5">
        {submitError && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {submitError}
          </div>
        )}

        {detailError && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {detailError}
          </div>
        )}

        {optionsError && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <p>{optionsError}</p>

            <button
              type="button"
              onClick={() => {
                setOptionsError(null);
                setOptionsLoading(true);
              }}
              className="inline-flex shrink-0 items-center gap-1 font-medium hover:underline"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        )}

        {(optionsLoading || detailLoading) && (
          <div className="flex items-center gap-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-600">
            <Loader2 className="h-4 w-4 animate-spin" />
            {detailLoading ? 'Loading deal details...' : 'Loading deal options...'}
          </div>
        )}

        <fieldset
          disabled={optionsLoading || detailLoading || Boolean(detailError) || Boolean(optionsError)}
          className="space-y-5 disabled:opacity-70"
        >
          <div>
            <label htmlFor="deal-name" className="mb-1.5 block text-sm font-medium text-gray-700">
              Deal name <span className="text-red-500">*</span>
            </label>

            <input
              id="deal-name"
              required
              autoFocus
              maxLength={255}
              value={form.name}
              onChange={(event) => updateField('name', event.target.value)}
              placeholder="Enter deal name"
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? 'deal-name-error' : undefined}
              className={getInputClass('name')}
            />

            {renderFieldError('name')}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="deal-pipeline" className="mb-1.5 block text-sm font-medium text-gray-700">
                Pipeline <span className="text-red-500">*</span>
              </label>

              <select
                id="deal-pipeline"
                value={form.pipelineId}
                disabled={optionsLoading || pipelines.length === 0}
                onChange={(event) => handlePipelineChange(event.target.value)}
                aria-invalid={Boolean(fieldErrors.pipelineId)}
                aria-describedby={fieldErrors.pipelineId ? 'deal-pipelineId-error' : undefined}
                className={getInputClass('pipelineId', 'bg-white disabled:bg-gray-50')}
              >
                <option value="">Select pipeline</option>

                {pipelines.map((pipeline) => (
                  <option key={pipeline.id} value={pipeline.id}>
                    {pipeline.name}
                  </option>
                ))}
              </select>

              {renderFieldError('pipelineId')}
            </div>

            <div>
              <label htmlFor="deal-stage" className="mb-1.5 block text-sm font-medium text-gray-700">
                Stage <span className="text-red-500">*</span>
              </label>

              <select
                id="deal-stage"
                value={form.stageId}
                disabled={optionsLoading || !form.pipelineId || stages.length === 0}
                onChange={(event) => updateField('stageId', event.target.value)}
                aria-invalid={Boolean(fieldErrors.stageId)}
                aria-describedby={fieldErrors.stageId ? 'deal-stageId-error' : undefined}
                className={getInputClass('stageId', 'bg-white disabled:bg-gray-50')}
              >
                <option value="">Select stage</option>

                {stages.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.name}
                  </option>
                ))}
              </select>

              {renderFieldError('stageId')}
            </div>
          </div>

          <div className="relative">
            <label htmlFor="deal-company-search" className="mb-1.5 block text-sm font-medium text-gray-700">
              Company
            </label>

            <input
              id="deal-company-search"
              type="text"
              value={companySearch}
              disabled={optionsLoading}
              onFocus={() => setShowCompanyOptions(true)}
              onChange={(event) => {
                const value = event.target.value;

                if (form.companyId) {
                  setForm((current) => ({
                    ...current,
                    companyId: '',
                    leadIds: [],
                    primaryLeadId: '',
                  }));
                }

                setCompanySearch(value);
                setShowCompanyOptions(true);
              }}
              placeholder="Search companies..."
              autoComplete="off"
              className={getInputClass('companyId')}
            />

            {form.companyId && (
              <button
                type="button"
                onClick={handleCompanyClear}
                className="absolute top-[34px] right-3 text-xs font-medium text-gray-500 hover:text-gray-800"
              >
                Clear
              </button>
            )}

            {showCompanyOptions && (
              <div className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
                {filteredCompanies.length > 0 ? (
                  filteredCompanies.map((company) => (
                    <button
                      key={company.id}
                      type="button"
                      onClick={() => handleCompanySelect(company)}
                      className="block w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                    >
                      {company.name}
                    </button>
                  ))
                ) : (
                  <p className="px-3 py-3 text-sm text-gray-500">No companies found.</p>
                )}
              </div>
            )}

            {renderFieldError('companyId')}

            {showCompanyOptions && (
              <button
                type="button"
                aria-label="Close company suggestions"
                className="fixed inset-0 z-10 cursor-default"
                onClick={() => setShowCompanyOptions(false)}
              />
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="deal-value" className="mb-1.5 block text-sm font-medium text-gray-700">
                Deal value
              </label>

              <input
                id="deal-value"
                type="number"
                min="0"
                step="0.01"
                value={form.value}
                onChange={(event) => updateField('value', event.target.value)}
                placeholder="e.g. 5000"
                aria-invalid={Boolean(fieldErrors.value)}
                aria-describedby={fieldErrors.value ? 'deal-value-error' : undefined}
                className={getInputClass('value')}
              />

              {renderFieldError('value')}
            </div>

            <div>
              <label htmlFor="deal-currency" className="mb-1.5 block text-sm font-medium text-gray-700">
                Currency
              </label>

              <input
                id="deal-currency"
                type="text"
                maxLength={3}
                value={form.currency}
                onChange={(event) => updateField('currency', event.target.value.toUpperCase())}
                placeholder="e.g. USD, INR"
                aria-invalid={Boolean(fieldErrors.currency)}
                aria-describedby={fieldErrors.currency ? 'deal-currency-error' : undefined}
                className={getInputClass('currency')}
              />

              {renderFieldError('currency')}
            </div>
          </div>

          <div>
            <label htmlFor="deal-close-date" className="mb-1.5 block text-sm font-medium text-gray-700">
              Expected close date
            </label>

            <input
              id="deal-close-date"
              type="date"
              value={form.expectedCloseDate}
              onChange={(event) => updateField('expectedCloseDate', event.target.value)}
              aria-invalid={Boolean(fieldErrors.expectedCloseDate)}
              aria-describedby={fieldErrors.expectedCloseDate ? 'deal-expectedCloseDate-error' : undefined}
              className={getInputClass('expectedCloseDate')}
            />

            {renderFieldError('expectedCloseDate')}
          </div>

          <div className="border-t border-gray-100 pt-4">
            <h3 className="mb-1 text-sm font-semibold text-gray-800">Associated leads</h3>

            <p className="mb-3 text-xs text-gray-500">
              Select people from the chosen company. You can choose one primary contact.
            </p>

            {!form.companyId ? (
              <p className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-4 text-center text-sm text-gray-500">
                Select a company above to see its associated people.
              </p>
            ) : optionsLoading ? (
              <p className="text-sm text-gray-500">Loading leads...</p>
            ) : (
              <>
                <input
                  type="search"
                  value={leadSearch}
                  onChange={(event) => setLeadSearch(event.target.value)}
                  placeholder="Search people by name or email..."
                  className="mb-3 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />

                {companyLeads.length === 0 ? (
                  <p className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm text-gray-500">
                    {leadSearch
                      ? 'No matching people found in this company.'
                      : 'No leads are associated with this company yet.'}
                  </p>
                ) : (
                  <div className="max-h-52 space-y-2 overflow-y-auto rounded-lg border border-gray-200 p-3">
                    {companyLeads.map((lead) => {
                      const selected = form.leadIds.includes(String(lead.id));

                      return (
                        <div key={lead.id} className="flex items-center justify-between gap-3">
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => handleLeadToggle(String(lead.id))}
                              className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                            />

                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium text-gray-800">{lead.name}</span>

                              <span className="block truncate text-xs text-gray-500">
                                {lead.email || 'No email available'}
                              </span>
                            </span>
                          </label>

                          {selected && (
                            <label className="flex shrink-0 items-center gap-1.5 text-xs text-gray-600">
                              <input
                                type="radio"
                                name="deal-primary-lead"
                                checked={form.primaryLeadId === String(lead.id)}
                                onChange={() => updateField('primaryLeadId', String(lead.id))}
                                className="h-3.5 w-3.5 border-gray-300 text-blue-600 focus:ring-blue-500"
                              />
                              Primary
                            </label>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {renderFieldError('leadIds')}
            {renderFieldError('primaryLeadId')}
          </div>

          <div>
            <label htmlFor="deal-description" className="mb-1.5 block text-sm font-medium text-gray-700">
              Description
            </label>

            <textarea
              id="deal-description"
              rows={3}
              value={form.description}
              onChange={(event) => updateField('description', event.target.value)}
              placeholder="Add details about this deal..."
              className={getInputClass('description', 'resize-y')}
            />

            {renderFieldError('description')}
          </div>
        </fieldset>

        <div className="flex justify-end gap-3 border-t border-gray-100 pt-4">
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={
              submitting ||
              optionsLoading ||
              detailLoading ||
              Boolean(detailError) ||
              Boolean(optionsError) ||
              pipelines.length === 0
            }
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}

            {submitting ? (isEditing ? 'Saving...' : 'Creating...') : isEditing ? 'Save changes' : 'Create deal'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
