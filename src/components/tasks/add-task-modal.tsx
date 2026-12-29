'use client';

import { useEffect, useMemo, useState } from 'react';
import { Search, Loader2, RefreshCw, X } from 'lucide-react';

import { Modal } from '@/components/ui/modal/modal';
import { apiRequest } from '@/lib/api-client';

type WorkspaceMember = {
  id: string;
  role: string;
  user: {
    id: string;
    name: string;
    email: string;
    image: string | null;
  };
};

type LeadOption = {
  id: number;
  name: string;
  email: string | null;
  company: { id: number; name: string } | null;
};

type DealOption = {
  id: number;
  name: string;
  company: { id: number; name: string } | null;
};

type OptionsResponse<T> = {
  data: T[];
  pagination?: {
    total: number;
  };
};

type MembersResponse = {
  members: WorkspaceMember[];
};

export type TaskEditData = {
  id: number;
  title: string;
  description: string | null;
  priority: 'P1' | 'P2' | 'P3';
  dueDate: string | null;
  assignedToId: string;
  leadId: number | null;
  dealId: number | null;
  visibility: 'EVERYONE' | 'PRIVATE';
  status: 'TODO' | 'IN_PROGRESS' | 'DONE';
};

type AddTaskModalProps = {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  onSuccess: () => void;
  task?: TaskEditData | null;
};

type SearchableOption = {
  value: string;
  label: string;
  description?: string;
};

function SearchableSelect({
  label,
  placeholder,
  value,
  options,
  onChange,
  disabled,
  required,
}: {
  label: string;
  placeholder: string;
  value: string;
  options: SearchableOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
}) {
  const [search, setSearch] = useState('');
  const [isOpen, setIsOpen] = useState(false);

  const selectedOption = options.find((option) => option.value === value);

  const filteredOptions = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return options;

    return options.filter(
      (option) => option.label.toLowerCase().includes(term) || option.description?.toLowerCase().includes(term),
    );
  }, [options, search]);

  useEffect(() => {
    if (!isOpen) setSearch('');
  }, [isOpen]);

  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-gray-700">
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </label>

      <div className="relative">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setIsOpen((current) => !current)}
          className="flex h-10 w-full items-center justify-between rounded-lg border border-gray-200 bg-white px-3 text-left text-sm text-gray-900 transition outline-none hover:border-gray-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:cursor-not-allowed disabled:bg-gray-50"
        >
          <span className={selectedOption ? 'truncate' : 'truncate text-gray-400'}>
            {selectedOption?.label ?? placeholder}
          </span>
          <span className="ml-2 text-gray-400">⌄</span>
        </button>

        {isOpen && (
          <>
            <button
              type="button"
              aria-label="Close options"
              className="fixed inset-0 z-20 cursor-default"
              onClick={() => setIsOpen(false)}
            />

            <div className="absolute top-full left-0 z-30 mt-1 w-full overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg">
              <div className="border-b border-gray-100 p-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-gray-400" />
                  <input
                    autoFocus
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search..."
                    className="h-9 w-full rounded-md border border-gray-200 pr-3 pl-8 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="max-h-52 overflow-y-auto p-1">
                {!required && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange('');
                      setIsOpen(false);
                    }}
                    className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-500 hover:bg-gray-50"
                  >
                    None
                  </button>
                )}

                {filteredOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      onChange(option.value);
                      setIsOpen(false);
                    }}
                    className={`w-full rounded-md px-3 py-2 text-left hover:bg-gray-50 ${
                      value === option.value ? 'bg-emerald-50' : ''
                    }`}
                  >
                    <span className="block truncate text-sm font-medium text-gray-800">{option.label}</span>
                    {option.description && (
                      <span className="block truncate text-xs text-gray-500">{option.description}</span>
                    )}
                  </button>
                ))}

                {filteredOptions.length === 0 && (
                  <p className="px-3 py-4 text-center text-sm text-gray-500">No results found.</p>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function AddTaskModal({ open, onClose, workspaceId, onSuccess, task = null }: AddTaskModalProps) {
  const isEditMode = task !== null;
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'P1' | 'P2' | 'P3'>('P2');
  const [dueDate, setDueDate] = useState('');
  const [assignedToId, setAssignedToId] = useState('');
  const [leadId, setLeadId] = useState('');
  const [dealId, setDealId] = useState('');
  const [visibility, setVisibility] = useState<'EVERYONE' | 'PRIVATE'>('EVERYONE');

  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [leads, setLeads] = useState<LeadOption[]>([]);
  const [deals, setDeals] = useState<DealOption[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();

    async function loadOptions() {
      setOptionsLoading(true);
      setOptionsError(null);

      try {
        const [membersResponse, leadsResponse, dealsResponse] = await Promise.all([
          apiRequest<MembersResponse>(`/workspaces/${encodeURIComponent(workspaceId)}/members`, {
            signal: controller.signal,
          }),
          apiRequest<OptionsResponse<LeadOption>>(
            `/workspaces/${encodeURIComponent(workspaceId)}/leads?page=1&limit=100&sortBy=name&sortOrder=asc`,
            { signal: controller.signal },
          ),
          apiRequest<OptionsResponse<DealOption>>(
            `/workspaces/${encodeURIComponent(workspaceId)}/deals?page=1&limit=100&sortBy=name&sortOrder=asc`,
            { signal: controller.signal },
          ),
        ]);

        if (controller.signal.aborted) return;

        setMembers(membersResponse.members);
        setLeads(leadsResponse.data);
        setDeals(dealsResponse.data);

        setAssignedToId((current) => {
          if (current && membersResponse.members.some((member) => member.user.id === current)) {
            return current;
          }

          return membersResponse.members[0]?.user.id ?? '';
        });
      } catch (error) {
        if (!controller.signal.aborted) {
          setOptionsError(error instanceof Error ? error.message : 'Unable to load task options.');
        }
      } finally {
        if (!controller.signal.aborted) setOptionsLoading(false);
      }
    }

    void loadOptions();

    return () => controller.abort();
  }, [open, workspaceId]);

  useEffect(() => {
    if (!open) return;

    setTitle(task?.title ?? '');
    setDescription(task?.description ?? '');
    setPriority(task?.priority ?? 'P2');
    setDueDate(task?.dueDate ? task.dueDate.slice(0, 10) : '');
    setAssignedToId(task?.assignedToId ?? '');
    setLeadId(task?.leadId ? String(task.leadId) : '');
    setDealId(task?.dealId ? String(task.dealId) : '');
    setVisibility(task?.visibility ?? 'EVERYONE');

    setFieldErrors({});
    setSubmitError(null);
  }, [open, task]);

  function resetForm() {
    setTitle('');
    setDescription('');
    setPriority('P2');
    setDueDate('');
    setAssignedToId('');
    setLeadId('');
    setDealId('');
    setVisibility('EVERYONE');
    setFieldErrors({});
    setSubmitError(null);
  }

  function handleClose() {
    if (submitting) return;
    resetForm();
    onClose();
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSubmitError(null);

    const errors: Record<string, string> = {};

    if (!title.trim()) {
      errors.title = 'Enter a task title.';
    } else if (title.trim().length > 255) {
      errors.title = 'Title must be 255 characters or fewer.';
    }

    if (!assignedToId) {
      errors.assignedToId = 'Select a workspace member to assign this task to.';
    }

    if (description.trim().length > 5000) {
      errors.description = 'Description must be 5,000 characters or fewer.';
    }

    if (leadId && !/^[1-9]\d*$/.test(leadId)) {
      errors.leadId = 'Select a valid lead.';
    }

    if (dealId && !/^[1-9]\d*$/.test(dealId)) {
      errors.dealId = 'Select a valid deal.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);

    try {
      const body = {
        title: title.trim(),
        description: description.trim() || null,
        priority,
        dueDate: dueDate ? new Date(`${dueDate}T00:00:00.000Z`).toISOString() : null,
        assignedToId,
        leadId: leadId || null,
        dealId: dealId || null,
        visibility,
      };

      if (isEditMode && task) {
        await apiRequest(`/workspaces/${encodeURIComponent(workspaceId)}/tasks/${task.id}`, {
          method: 'PATCH',
          body,
        });
      } else {
        await apiRequest(`/workspaces/${encodeURIComponent(workspaceId)}/tasks`, {
          method: 'POST',
          body,
        });
      }

      resetForm();
      onSuccess();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : `Unable to ${isEditMode ? 'update' : 'create'} task.`);
    } finally {
      setSubmitting(false);
    }
  }

  const memberOptions: SearchableOption[] = members.map((member) => ({
    value: member.user.id,
    label: member.user.name || member.user.email,
    description: `${member.user.email} · ${member.role}`,
  }));

  const leadOptions: SearchableOption[] = leads.map((lead) => ({
    value: String(lead.id),
    label: lead.name,
    description: [lead.email, lead.company?.name].filter(Boolean).join(' · '),
  }));

  const dealOptions: SearchableOption[] = deals.map((deal) => ({
    value: String(deal.id),
    label: deal.name,
    description: deal.company?.name ?? undefined,
  }));

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={isEditMode ? 'Edit task' : 'Add task'}
      description={
        isEditMode ? 'Update task details and assignments.' : 'Create a task and assign it to a workspace member.'
      }
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {optionsError && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5">
            <p className="text-sm text-red-700">{optionsError}</p>
            <button
              type="button"
              onClick={() => setOptionsError(null)}
              className="text-red-500 hover:text-red-700"
              aria-label="Dismiss error"
            >
              <X className="size-4" />
            </button>
          </div>
        )}

        {submitError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
            {submitError}
          </div>
        )}

        <div>
          <label htmlFor="task-title" className="mb-1.5 block text-sm font-medium text-gray-700">
            Task title <span className="text-red-500">*</span>
          </label>
          <input
            id="task-title"
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={255}
            placeholder="e.g. Follow up with the prospect"
            className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm text-gray-900 transition outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
          {fieldErrors.title && <p className="mt-1 text-xs text-red-600">{fieldErrors.title}</p>}
        </div>

        <div>
          <label htmlFor="task-description" className="mb-1.5 block text-sm font-medium text-gray-700">
            Description
          </label>
          <textarea
            id="task-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            maxLength={5000}
            placeholder="Add details about this task..."
            className="w-full resize-y rounded-lg border border-gray-200 px-3 py-2.5 text-sm text-gray-900 transition outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
          {fieldErrors.description && <p className="mt-1 text-xs text-red-600">{fieldErrors.description}</p>}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="task-priority" className="block text-sm font-medium text-gray-700">
              Priority
            </label>
            <select
              id="task-priority"
              value={priority}
              onChange={(event) => setPriority(event.target.value as 'P1' | 'P2' | 'P3')}
              className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            >
              <option value="P1">High</option>
              <option value="P2">Medium</option>
              <option value="P3">Low</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="task-due-date" className="block text-sm font-medium text-gray-700">
              Due date
            </label>
            <input
              id="task-due-date"
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </div>
        </div>

        <div className="space-y-4">
          <SearchableSelect
            label="Assignee"
            placeholder={optionsLoading ? 'Loading workspace members...' : 'Select assignee'}
            value={assignedToId}
            options={memberOptions}
            onChange={setAssignedToId}
            disabled={optionsLoading || members.length === 0}
            required
          />
          {fieldErrors.assignedToId && <p className="-mt-3 text-xs text-red-600">{fieldErrors.assignedToId}</p>}
          {!optionsLoading && members.length === 0 && !optionsError && (
            <p className="-mt-3 text-xs text-amber-700">No workspace members are available to assign this task to.</p>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <SearchableSelect
                label="Related lead"
                placeholder="Select a lead (optional)"
                value={leadId}
                options={leadOptions}
                onChange={setLeadId}
                disabled={optionsLoading}
              />
              {fieldErrors.leadId && <p className="mt-1 text-xs text-red-600">{fieldErrors.leadId}</p>}
            </div>

            <div>
              <SearchableSelect
                label="Related deal"
                placeholder="Select a deal (optional)"
                value={dealId}
                options={dealOptions}
                onChange={setDealId}
                disabled={optionsLoading}
              />
              {fieldErrors.dealId && <p className="mt-1 text-xs text-red-600">{fieldErrors.dealId}</p>}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="task-visibility" className="block text-sm font-medium text-gray-700">
            Visibility
          </label>
          <select
            id="task-visibility"
            value={visibility}
            onChange={(event) => setVisibility(event.target.value as 'EVERYONE' | 'PRIVATE')}
            className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          >
            <option value="EVERYONE">Everyone — visible to the workspace</option>
            <option value="PRIVATE">Private — visible to you and the assignee</option>
          </select>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-gray-100 pt-4">
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || optionsLoading || members.length === 0}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                {isEditMode ? 'Saving...' : 'Creating...'}
              </>
            ) : optionsLoading ? (
              <>
                <RefreshCw className="size-4 animate-spin" />
                Loading...
              </>
            ) : isEditMode ? (
              'Save changes'
            ) : (
              'Create task'
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
