'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { Search, MoreHorizontal, CheckSquare } from 'lucide-react';

import type { ColumnDef } from '@tanstack/react-table';
import { DataTable, dataTableFeatures } from '@/components/ui/data-table/data-table';
import { apiRequest } from '@/lib/api-client';

import { useRegisterAppHeaderAction } from '@/components/layout/app-header-action-context';
import { AddTaskModal, type TaskEditData } from '@/components/tasks/add-task-modal';

type TaskStatusValue = 'TODO' | 'IN_PROGRESS' | 'DONE';
type TaskPriorityValue = 'P1' | 'P2' | 'P3';

type TaskApiItem = {
  id: number;
  title: string;
  description: string | null;
  status: TaskStatusValue;
  priority: TaskPriorityValue;
  dueDate: string | null;
  completedAt: string | null;
  assignedToId: string;
  createdById: string;
  leadId: number | null;
  dealId: number | null;
  visibility: 'EVERYONE' | 'PRIVATE';
  createdAt: string;
  updatedAt: string;
};

type TasksResponse = {
  data: TaskApiItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasPreviousPage: boolean;
    hasNextPage: boolean;
  };
};

type Task = {
  id: number;
  title: string;
  relatedTo: string;
  dueDate: string;
  dueDateValue: string | null;
  priority: 'Low' | 'Medium' | 'High';
  status: 'To do' | 'In progress' | 'Completed';
  assignee: string;
  apiTask: TaskEditData;
};

const statusLabels: Record<TaskStatusValue, Task['status']> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  DONE: 'Completed',
};

const statusApiValues: Record<Task['status'], TaskStatusValue> = {
  'To do': 'TODO',
  'In progress': 'IN_PROGRESS',
  Completed: 'DONE',
};

const priorityLabels: Record<TaskPriorityValue, Task['priority']> = {
  P1: 'High',
  P2: 'Medium',
  P3: 'Low',
};

const statusStyles: Record<Task['status'], string> = {
  'To do': 'bg-gray-100 text-gray-700',
  'In progress': 'bg-blue-50 text-blue-700',
  Completed: 'bg-emerald-50 text-emerald-700',
};

const priorityStyles: Record<Task['priority'], string> = {
  Low: 'bg-gray-100 text-gray-600',
  Medium: 'bg-amber-50 text-amber-700',
  High: 'bg-red-50 text-red-700',
};

const statuses: Task['status'][] = ['To do', 'In progress', 'Completed'];
const priorities: Task['priority'][] = ['Low', 'Medium', 'High'];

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

function getRelatedTo(task: TaskApiItem) {
  const relations: string[] = [];

  if (task.leadId !== null) {
    relations.push(`Lead #${task.leadId}`);
  }

  if (task.dealId !== null) {
    relations.push(`Deal #${task.dealId}`);
  }

  return relations.length > 0 ? relations.join(' · ') : '—';
}

export default function TasksPage() {
  const params = useParams<{ workspaceId: string }>();
  const workspaceId = params.workspaceId;

  const [tasks, setTasks] = useState<Task[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [activeMenu, setActiveMenu] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAddTaskOpen, setIsAddTaskOpen] = useState(false);

  const [updatingTaskId, setUpdatingTaskId] = useState<number | null>(null);
  const [statusUpdateError, setStatusUpdateError] = useState<string | null>(null);

  const [selectedTask, setSelectedTask] = useState<TaskEditData | null>(null);

  const handleAddTask = useCallback(() => {
    setIsAddTaskOpen(true);
  }, []);

  useRegisterAppHeaderAction(handleAddTask);

  const handleEditTask = useCallback((task: TaskEditData) => {
    if (task.status === 'DONE') return;

    setSelectedTask(task);
  }, []);

  const handleStatusChange = useCallback(
    async (taskId: number, nextStatus: Task['status']) => {
      const previousTask = tasks.find((task) => task.id === taskId);

      if (!previousTask || previousTask.status === nextStatus || updatingTaskId !== null) {
        return;
      }

      setUpdatingTaskId(taskId);
      setStatusUpdateError(null);

      // Optimistic update
      setTasks((currentTasks) =>
        currentTasks.map((task) => (task.id === taskId ? { ...task, status: nextStatus } : task)),
      );

      try {
        const response = await apiRequest<{ data: TaskApiItem }>(
          `/workspaces/${encodeURIComponent(workspaceId)}/tasks/${taskId}`,
          {
            method: 'PATCH',
            body: {
              status: statusApiValues[nextStatus],
            },
          },
        );

        // Reconcile with the server response
        setTasks((currentTasks) =>
          currentTasks.map((task) =>
            task.id === taskId
              ? {
                  ...task,
                  status: statusLabels[response.data.status],
                }
              : task,
          ),
        );
      } catch (err) {
        // Roll back optimistic update
        setTasks((currentTasks) =>
          currentTasks.map((task) => (task.id === taskId ? { ...task, status: previousTask.status } : task)),
        );

        setStatusUpdateError(err instanceof Error ? err.message : 'Unable to update task status.');
      } finally {
        setUpdatingTaskId(null);
      }
    },
    [workspaceId, tasks, updatingTaskId],
  );

  const loadTasks = useCallback(
    async (isActive: () => boolean = () => true) => {
      setLoading(true);
      setError(null);

      try {
        const response = await apiRequest<TasksResponse>(
          `/workspaces/${encodeURIComponent(workspaceId)}/tasks?page=1&limit=100&sortBy=dueDate&sortOrder=asc`,
        );

        if (!isActive()) return;

        const mappedTasks: Task[] = response.data.map((task) => ({
          id: task.id,
          title: task.title,
          relatedTo: getRelatedTo(task),
          dueDate: formatDate(task.dueDate),
          dueDateValue: task.dueDate,
          priority: priorityLabels[task.priority],
          status: statusLabels[task.status],
          assignee: task.assignedToId,
          apiTask: task,
        }));

        setTasks(mappedTasks);
        setTotal(response.pagination.total);
      } catch (err) {
        if (!isActive()) return;

        setError(err instanceof Error ? err.message : 'Unable to load tasks.');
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

    void loadTasks(() => active);

    return () => {
      active = false;
    };
  }, [loadTasks]);

  const filteredTasks = useMemo(() => {
    const searchTerm = search.trim().toLowerCase();

    return tasks.filter((task) => {
      const matchesSearch =
        !searchTerm ||
        task.title.toLowerCase().includes(searchTerm) ||
        task.relatedTo.toLowerCase().includes(searchTerm) ||
        task.assignee.toLowerCase().includes(searchTerm);

      const matchesStatus = statusFilter === 'all' || task.status === statusFilter;

      const matchesPriority = priorityFilter === 'all' || task.priority === priorityFilter;

      return matchesSearch && matchesStatus && matchesPriority;
    });
  }, [tasks, search, statusFilter, priorityFilter]);

  const columns: ColumnDef<typeof dataTableFeatures, Task>[] = [
    {
      accessorKey: 'title',
      header: 'Task',
      enableSorting: true,
      cell: ({ row }) => (
        <button
          type="button"
          onClick={() => handleEditTask(row.original.apiTask)}
          disabled={row.original.status === 'Completed'}
          className="flex items-center gap-3 text-left disabled:cursor-default"
        >
          <p className="cursor-pointer text-sm font-medium text-gray-900">{row.original.title}</p>
        </button>
      ),
    },
    {
      accessorKey: 'relatedTo',
      header: 'Related to',
      enableSorting: false,
    },
    {
      accessorKey: 'dueDateValue',
      header: 'Due date',
      enableSorting: true,
      cell: ({ row }) => <span className="text-sm text-gray-700">{row.original.dueDate}</span>,
    },
    {
      accessorKey: 'priority',
      header: 'Priority',
      enableSorting: true,
      cell: ({ row }) => (
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${priorityStyles[row.original.priority]}`}
        >
          {row.original.priority}
        </span>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      enableSorting: true,
      cell: ({ row }) => {
        const task = row.original;
        const isUpdating = updatingTaskId === task.id;
        const isCompleted = task.status === 'Completed';

        return (
          <div className="relative inline-flex items-center">
            <select
              aria-label={`Change status for ${task.title}`}
              value={task.status}
              disabled={isUpdating || isCompleted || updatingTaskId !== null}
              onChange={(event) => void handleStatusChange(task.id, event.target.value as Task['status'])}
              className={`appearance-none rounded-full border-0 py-1 pr-7 pl-2.5 text-xs font-medium transition outline-none focus:ring-2 focus:ring-emerald-200 disabled:cursor-not-allowed disabled:opacity-70 ${
                statusStyles[task.status]
              }`}
            >
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>

            {!isCompleted && (
              <span className="pointer-events-none absolute right-2 text-current">
                {isUpdating ? (
                  <span className="block size-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
                ) : (
                  <span className="text-[9px]">▾</span>
                )}
              </span>
            )}
          </div>
        );
      },
    },
    {
      accessorKey: 'assignee',
      header: 'Assignee ID',
      enableSorting: false,
      cell: ({ row }) => <span className="text-xs text-gray-500">{row.original.assignee}</span>,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => {
        const task = row.original;

        return (
          <div className="relative">
            <button
              type="button"
              aria-label={`Actions for ${task.title}`}
              onClick={() => setActiveMenu(activeMenu === task.id ? null : task.id)}
              className="rounded-lg p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700"
            >
              <MoreHorizontal className="size-4" />
            </button>

            {activeMenu === task.id && (
              <div className="absolute top-10 right-8 z-10 w-36 rounded-lg border border-gray-200 bg-white p-1 text-left shadow-lg">
                <button
                  type="button"
                  onClick={() => setActiveMenu(null)}
                  className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                >
                  View task
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMenu(null)}
                  className="w-full rounded-md px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
                >
                  Edit task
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
            data={filteredTasks}
            columns={columns}
            loading={loading}
            emptyMessage={
              search || statusFilter !== 'all' || priorityFilter !== 'all'
                ? 'No tasks match your search or filters.'
                : 'No tasks yet. Create a task to get started.'
            }
          >
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search tasks..."
                className="h-9 w-full rounded-lg border border-gray-200 bg-white pr-3 pl-9 text-sm text-gray-900 transition outline-none placeholder:text-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 sm:w-56"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 transition outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            >
              <option value="all">All statuses</option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(event) => setPriorityFilter(event.target.value)}
              className="h-9 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 transition outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            >
              <option value="all">All priorities</option>
              {priorities.map((priority) => (
                <option key={priority} value={priority}>
                  {priority}
                </option>
              ))}
            </select>
          </DataTable>

          {statusUpdateError && (
            <div className="flex items-center justify-between gap-3 border-t border-red-100 bg-red-50 px-4 py-3">
              <p className="text-sm text-red-700">{statusUpdateError}</p>

              <button
                type="button"
                onClick={() => setStatusUpdateError(null)}
                className="text-sm font-medium text-red-700 hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {!loading && !error && (
            <div className="border-t border-gray-100 px-4 py-3 text-xs text-gray-500">
              Showing {filteredTasks.length} of {total} tasks
              {total > tasks.length && (
                <span className="ml-1">· Only the first {tasks.length} records are loaded.</span>
              )}
            </div>
          )}

          {error && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-red-100 bg-red-50 px-4 py-3">
              <p className="text-sm text-red-700">{error}</p>
              <button
                type="button"
                onClick={() => void loadTasks()}
                className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
              >
                Retry
              </button>
            </div>
          )}
        </div>
      </section>

      <AddTaskModal
        open={isAddTaskOpen || selectedTask !== null}
        onClose={() => {
          setIsAddTaskOpen(false);
          setSelectedTask(null);
        }}
        workspaceId={workspaceId}
        task={selectedTask}
        onSuccess={() => {
          setIsAddTaskOpen(false);
          setSelectedTask(null);
          void loadTasks();
        }}
      />
    </div>
  );
}
