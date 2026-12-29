'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';

import { Modal } from '@/components/ui/modal/modal';
import { apiRequest } from '@/lib/api-client';
import { createCompanyFrontendSchema } from '@/lib/schemas/create-company-frontend.schema';

type AddCompanyModalProps = {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  editId?: number | null;
  industries: string[];
  onIndustryAdded: (industry: string) => void;
  onSuccess: () => void;
};

type CompanyFormState = {
  name: string;
  website: string;
  industry: string;
  address: string;
  city: string;
  state: string;
  country: string;
  description: string;
};

type CompanyField = keyof CompanyFormState;

type CompanyDetail = {
  id: number;
  name: string;
  website: string | null;
  industry: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  description: string | null;
};

type CompanyDetailResponse = {
  data: CompanyDetail;
};

const initialForm: CompanyFormState = {
  name: '',
  website: '',
  industry: '',
  address: '',
  city: '',
  state: '',
  country: '',
  description: '',
};

export function AddCompanyModal({
  open,
  onClose,
  workspaceId,
  editId = null,
  industries,
  onIndustryAdded,
  onSuccess,
}: AddCompanyModalProps) {
  const isEditing = editId !== null;

  const [form, setForm] = useState<CompanyFormState>(initialForm);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<CompanyField, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showNewIndustry, setShowNewIndustry] = useState(false);
  const [newIndustry, setNewIndustry] = useState('');

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();

    async function loadCompany() {
      setForm(initialForm);
      setFieldErrors({});
      setSubmitError(null);
      setDetailError(null);
      setShowNewIndustry(false);
      setNewIndustry('');

      if (editId === null) return;

      setDetailLoading(true);

      try {
        const response = await apiRequest<CompanyDetailResponse>(
          `/workspaces/${encodeURIComponent(workspaceId)}/companies/${editId}`,
          { signal: controller.signal },
        );

        if (controller.signal.aborted) return;

        const company = response.data;

        setForm({
          name: company.name ?? '',
          website: company.website ?? '',
          industry: company.industry ?? '',
          address: company.address ?? '',
          city: company.city ?? '',
          state: company.state ?? '',
          country: company.country ?? '',
          description: company.description ?? '',
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        setDetailError(error instanceof Error ? error.message : 'Unable to load company details.');
      } finally {
        if (!controller.signal.aborted) {
          setDetailLoading(false);
        }
      }
    }

    void loadCompany();

    return () => controller.abort();
  }, [open, workspaceId, editId]);

  function updateField<K extends CompanyField>(field: K, value: CompanyFormState[K]) {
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

  function handleClose() {
    if (submitting) return;

    setForm(initialForm);
    setFieldErrors({});
    setSubmitError(null);
    setDetailError(null);
    setShowNewIndustry(false);
    setNewIndustry('');
    onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSubmitError(null);
    setFieldErrors({});

    const validationResult = createCompanyFrontendSchema.safeParse({
      ...form,
      name: form.name,
      website: form.website.trim() || undefined,
      industry: form.industry,
      address: form.address,
      city: form.city,
      state: form.state,
      country: form.country,
      description: form.description,
    });

    if (!validationResult.success) {
      const errors: Partial<Record<CompanyField, string>> = {};

      for (const issue of validationResult.error.issues) {
        const field = issue.path[0];

        if (typeof field === 'string' && field in form && !errors[field as CompanyField]) {
          errors[field as CompanyField] = issue.message;
        }
      }

      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);

    try {
      await apiRequest(
        isEditing
          ? `/workspaces/${encodeURIComponent(workspaceId)}/companies/${editId}`
          : `/workspaces/${encodeURIComponent(workspaceId)}/companies`,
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
        error instanceof Error ? error.message : isEditing ? 'Unable to update company.' : 'Unable to create company.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  function getInputClass(field: CompanyField, extra = '') {
    return [
      'w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2',
      fieldErrors[field]
        ? 'border-red-500 focus:border-red-500 focus:ring-red-100'
        : 'border-gray-300 focus:border-blue-500 focus:ring-blue-100',
      extra,
    ].join(' ');
  }

  function renderFieldError(field: CompanyField) {
    const error = fieldErrors[field];

    if (!error) return null;

    return (
      <p id={`company-${field}-error`} role="alert" className="mt-1.5 text-xs font-medium text-red-600">
        {error}
      </p>
    );
  }

  function handleAddIndustry() {
    const value = newIndustry.trim();

    if (!value) return;

    const existing = industries.find((industry) => industry.toLowerCase() === value.toLowerCase());

    const industry = existing ?? value;

    if (!existing) {
      onIndustryAdded(industry);
    }

    updateField('industry', industry);
    setNewIndustry('');
    setShowNewIndustry(false);
  }

  function renderInput(
    field: CompanyField,
    label: string,
    options: {
      placeholder?: string;
      type?: string;
      required?: boolean;
      maxLength?: number;
    } = {},
  ) {
    const id = `company-${field}`;

    return (
      <div>
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-gray-700">
          {label}
          {options.required && <span className="text-red-500"> *</span>}
        </label>

        <input
          id={id}
          type={options.type ?? 'text'}
          required={options.required}
          maxLength={options.maxLength}
          value={form[field]}
          onChange={(event) => updateField(field, event.target.value)}
          placeholder={options.placeholder}
          aria-invalid={Boolean(fieldErrors[field])}
          aria-describedby={fieldErrors[field] ? `company-${field}-error` : undefined}
          className={getInputClass(field)}
        />

        {renderFieldError(field)}
      </div>
    );
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={isEditing ? 'Edit company' : 'Add company'}
      description={isEditing ? 'Update the company details.' : 'Add a new company to your workspace.'}
      size="md"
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

        {detailLoading && (
          <div className="flex items-center gap-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-600">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading company details...
          </div>
        )}

        <fieldset disabled={detailLoading || Boolean(detailError)} className="space-y-5 disabled:opacity-70">
          {renderInput('name', 'Company name', {
            placeholder: 'Enter company name',
            required: true,
            maxLength: 255,
          })}

          {renderInput('website', 'Website', {
            placeholder: 'https://example.com',
            type: 'url',
          })}

          <div>
            <label htmlFor="company-industry" className="mb-1.5 block text-sm font-medium text-gray-700">
              Industry
            </label>

            <select
              id="company-industry"
              value={form.industry}
              onChange={(event) => {
                if (event.target.value === '__add_new_industry__') {
                  setShowNewIndustry(true);
                  return;
                }

                updateField('industry', event.target.value);
                setShowNewIndustry(false);
              }}
              aria-invalid={Boolean(fieldErrors.industry)}
              aria-describedby={fieldErrors.industry ? 'company-industry-error' : undefined}
              className={getInputClass('industry', 'bg-white')}
            >
              <option value="">Select industry</option>

              {form.industry && !industries.includes(form.industry) && (
                <option value={form.industry}>{form.industry}</option>
              )}

              {industries.map((industry) => (
                <option key={industry} value={industry}>
                  {industry}
                </option>
              ))}

              <option value="__add_new_industry__">+ Add new industry</option>
            </select>

            {renderFieldError('industry')}

            {showNewIndustry && (
              <div className="mt-2 flex gap-2">
                <input
                  autoFocus
                  value={newIndustry}
                  onChange={(event) => setNewIndustry(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      handleAddIndustry();
                    }
                  }}
                  placeholder="Enter new industry"
                  maxLength={255}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />

                <button
                  type="button"
                  onClick={handleAddIndustry}
                  disabled={!newIndustry.trim()}
                  className="shrink-0 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Add
                </button>
              </div>
            )}
          </div>

          <div className="border-t border-gray-100 pt-4">
            <h3 className="mb-3 text-sm font-semibold text-gray-800">Location</h3>

            <div className="space-y-4">
              {renderInput('address', 'Street address', {
                placeholder: 'Street address',
                maxLength: 255,
              })}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {renderInput('city', 'City', { maxLength: 255 })}
                {renderInput('state', 'State / Province', { maxLength: 255 })}
                {renderInput('country', 'Country', { maxLength: 255 })}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="company-description" className="mb-1.5 block text-sm font-medium text-gray-700">
              Description
            </label>

            <textarea
              id="company-description"
              rows={3}
              value={form.description}
              onChange={(event) => updateField('description', event.target.value)}
              placeholder="Add some details about this company..."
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
            disabled={submitting || detailLoading || Boolean(detailError)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting ? (isEditing ? 'Saving...' : 'Creating...') : isEditing ? 'Save changes' : 'Create company'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
