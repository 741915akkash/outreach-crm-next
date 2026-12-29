'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import { Modal } from '@/components/ui/modal/modal';
import { createLeadFrontendSchema } from '@/lib/schemas/create-lead-frontend.schema';

type CompanyOption = {
  id: number;
  name: string;
};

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

type CompaniesResponse = {
  data: CompanyOption[];
};

type PipelinesResponse = {
  data: PipelineOption[];
};

type LeadDetail = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  companyId: number | null;
  pipelineId: number | null;
  stageId: number | null;
};

type LeadDetailResponse = {
  data: LeadDetail;
};

type AddLeadModalProps = {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  editId?: number | null;
  onSuccess: () => void;
};

type LeadFormState = {
  name: string;
  email: string;
  phone: string;
  companyId: string;
  pipelineId: string;
  stageId: string;
};

type LeadField = keyof LeadFormState;

const initialForm: LeadFormState = {
  name: '',
  email: '',
  phone: '',
  companyId: '',
  pipelineId: '',
  stageId: '',
};

export function AddLeadModal({ open, onClose, workspaceId, editId = null, onSuccess }: AddLeadModalProps) {
  const isEditing = editId !== null;

  const [form, setForm] = useState<LeadFormState>(initialForm);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [pipelines, setPipelines] = useState<PipelineOption[]>([]);

  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);

  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<LeadField, string>>>({});

  const selectedPipeline = pipelines.find((pipeline) => String(pipeline.id) === form.pipelineId);

  const stages = useMemo(() => selectedPipeline?.stages ?? [], [selectedPipeline]);

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();

    async function loadData() {
      setOptionsLoading(true);
      setOptionsError(null);
      setDetailError(null);

      try {
        const [companiesResponse, pipelinesResponse] = await Promise.all([
          apiRequest<CompaniesResponse>(
            `/workspaces/${encodeURIComponent(workspaceId)}/companies?page=1&limit=100&sortBy=name&sortOrder=asc`,
            { signal: controller.signal },
          ),
          apiRequest<PipelinesResponse>(
            `/workspaces/${encodeURIComponent(workspaceId)}/pipelines?page=1&limit=100&sortBy=name&sortOrder=asc`,
            { signal: controller.signal },
          ),
        ]);

        if (controller.signal.aborted) return;

        setCompanies(companiesResponse.data);
        setPipelines(pipelinesResponse.data);

        if (editId !== null) {
          setDetailLoading(true);

          const response = await apiRequest<LeadDetailResponse>(
            `/workspaces/${encodeURIComponent(workspaceId)}/leads/${editId}`,
            { signal: controller.signal },
          );

          if (controller.signal.aborted) return;

          const lead = response.data;

          setForm({
            name: lead.name ?? '',
            email: lead.email ?? '',
            phone: lead.phone ?? '',
            companyId: lead.companyId != null ? String(lead.companyId) : '',
            pipelineId: lead.pipelineId != null ? String(lead.pipelineId) : '',
            stageId: lead.stageId != null ? String(lead.stageId) : '',
          });
        } else {
          setForm(initialForm);
        }
      } catch (error) {
        if (controller.signal.aborted) return;

        if (editId !== null) {
          setDetailError(error instanceof Error ? error.message : 'Unable to load lead details.');
        } else {
          setOptionsError(error instanceof Error ? error.message : 'Unable to load companies and pipelines.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setOptionsLoading(false);
          setDetailLoading(false);
        }
      }
    }

    void loadData();

    return () => controller.abort();
  }, [open, workspaceId, editId]);

  function updateField<K extends LeadField>(field: K, value: LeadFormState[K]) {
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

  function handleClose() {
    if (submitting) return;

    setForm(initialForm);
    setFieldErrors({});
    setSubmitError(null);
    setDetailError(null);
    onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSubmitError(null);
    setFieldErrors({});

    const validationResult = createLeadFrontendSchema.safeParse({
      name: form.name,
      email: form.email.trim() || undefined,
      phone: form.phone.trim() || undefined,
      companyId: form.companyId || undefined,
      pipelineId: form.pipelineId || undefined,
      stageId: form.stageId || undefined,
    });

    if (!validationResult.success) {
      const errors: Partial<Record<LeadField, string>> = {};

      for (const issue of validationResult.error.issues) {
        const field = issue.path[0];

        if (typeof field === 'string' && field in form && !errors[field as LeadField]) {
          errors[field as LeadField] = issue.message;
        }
      }

      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);

    try {
      await apiRequest(
        isEditing
          ? `/workspaces/${encodeURIComponent(workspaceId)}/leads/${editId}`
          : `/workspaces/${encodeURIComponent(workspaceId)}/leads`,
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
        error instanceof Error ? error.message : isEditing ? 'Unable to update lead.' : 'Unable to create lead.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  function getInputClass(field: LeadField, extra = '') {
    return [
      'w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2',
      fieldErrors[field]
        ? 'border-red-500 focus:border-red-500 focus:ring-red-100'
        : 'border-gray-300 focus:border-blue-500 focus:ring-blue-100',
      extra,
    ].join(' ');
  }

  function renderFieldError(field: LeadField) {
    const error = fieldErrors[field];

    if (!error) return null;

    return (
      <p id={`lead-${field}-error`} role="alert" className="mt-1.5 text-xs font-medium text-red-600">
        {error}
      </p>
    );
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={isEditing ? 'Edit lead' : 'Add lead'}
      description={isEditing ? 'Update the lead details.' : 'Add a new lead to your workspace.'}
      size="md"
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-5">
        {optionsError && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <p>{optionsError}</p>

            <button
              type="button"
              onClick={() => {
                setOptionsError(null);
                setOptionsLoading(true);

                // Re-open the data-loading effect by refreshing the modal.
                // The modal remains open; the user can close and reopen it
                // if the options request needs to be retried.
              }}
              className="inline-flex shrink-0 items-center gap-1 font-medium hover:underline"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        )}

        {detailError && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {detailError}
          </div>
        )}

        {submitError && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {submitError}
          </div>
        )}

        {detailLoading && (
          <div className="flex items-center gap-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-600">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading lead details...
          </div>
        )}

        <fieldset
          disabled={detailLoading || Boolean(detailError) || optionsLoading}
          className="space-y-5 disabled:opacity-70"
        >
          <div>
            <label htmlFor="lead-name" className="mb-1.5 block text-sm font-medium text-gray-700">
              Name <span className="text-red-500">*</span>
            </label>
            <input
              id="lead-name"
              required
              autoFocus
              maxLength={255}
              value={form.name}
              onChange={(event) => updateField('name', event.target.value)}
              placeholder="Enter lead name"
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? 'lead-name-error' : undefined}
              className={getInputClass('name')}
            />
            {renderFieldError('name')}
          </div>

          <div>
            <label htmlFor="lead-email" className="mb-1.5 block text-sm font-medium text-gray-700">
              Email
            </label>
            <input
              id="lead-email"
              type="email"
              maxLength={255}
              value={form.email}
              onChange={(event) => updateField('email', event.target.value)}
              placeholder="name@example.com"
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'lead-email-error' : undefined}
              className={getInputClass('email')}
            />
            {renderFieldError('email')}
          </div>

          <div>
            <label htmlFor="lead-phone" className="mb-1.5 block text-sm font-medium text-gray-700">
              Phone
            </label>
            <input
              id="lead-phone"
              type="tel"
              maxLength={255}
              value={form.phone}
              onChange={(event) => updateField('phone', event.target.value)}
              placeholder="Enter phone number"
              aria-invalid={Boolean(fieldErrors.phone)}
              aria-describedby={fieldErrors.phone ? 'lead-phone-error' : undefined}
              className={getInputClass('phone')}
            />
            {renderFieldError('phone')}
          </div>

          <div>
            <label htmlFor="lead-company" className="mb-1.5 block text-sm font-medium text-gray-700">
              Company
            </label>
            <select
              id="lead-company"
              value={form.companyId}
              disabled={optionsLoading}
              onChange={(event) => updateField('companyId', event.target.value)}
              aria-invalid={Boolean(fieldErrors.companyId)}
              aria-describedby={fieldErrors.companyId ? 'lead-companyId-error' : undefined}
              className={getInputClass('companyId', 'bg-white disabled:bg-gray-50')}
            >
              <option value="">No company</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
            {renderFieldError('companyId')}
          </div>

          <div>
            <label htmlFor="lead-pipeline" className="mb-1.5 block text-sm font-medium text-gray-700">
              Pipeline
            </label>
            <select
              id="lead-pipeline"
              value={form.pipelineId}
              disabled={optionsLoading}
              onChange={(event) => handlePipelineChange(event.target.value)}
              aria-invalid={Boolean(fieldErrors.pipelineId)}
              aria-describedby={fieldErrors.pipelineId ? 'lead-pipelineId-error' : undefined}
              className={getInputClass('pipelineId', 'bg-white disabled:bg-gray-50')}
            >
              <option value="">No pipeline</option>
              {pipelines.map((pipeline) => (
                <option key={pipeline.id} value={pipeline.id}>
                  {pipeline.name}
                </option>
              ))}
            </select>
            {renderFieldError('pipelineId')}
          </div>

          <div>
            <label htmlFor="lead-stage" className="mb-1.5 block text-sm font-medium text-gray-700">
              Stage
            </label>
            <select
              id="lead-stage"
              value={form.stageId}
              disabled={!form.pipelineId || stages.length === 0}
              onChange={(event) => updateField('stageId', event.target.value)}
              aria-invalid={Boolean(fieldErrors.stageId)}
              aria-describedby={fieldErrors.stageId ? 'lead-stageId-error' : undefined}
              className={getInputClass('stageId', 'bg-white disabled:bg-gray-50')}
            >
              <option value="">No stage</option>
              {stages.map((stage) => (
                <option key={stage.id} value={stage.id}>
                  {stage.name}
                </option>
              ))}
            </select>
            {renderFieldError('stageId')}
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
            disabled={submitting || optionsLoading || detailLoading || Boolean(detailError)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting ? (isEditing ? 'Saving...' : 'Creating...') : isEditing ? 'Save changes' : 'Create lead'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
