import { Info } from 'lucide-react';

const workspacePermissions = [
  {
    operation: 'View workspace members',
    owner: 'Yes',
    admin: 'Yes',
    member: 'Yes',
  },
  {
    operation: 'View pending invitations',
    owner: 'Yes',
    admin: 'Yes',
    member: 'No',
  },
  {
    operation: 'Create invitations',
    owner: 'Yes',
    admin: 'No',
    member: 'No',
  },
  {
    operation: 'Resend or revoke invitations',
    owner: 'Yes',
    admin: 'No',
    member: 'No',
  },
  {
    operation: 'Change member roles',
    owner: 'Yes',
    admin: 'No',
    member: 'No',
  },
  {
    operation: 'Remove workspace members',
    owner: 'Yes',
    admin: 'No',
    member: 'No',
  },
  {
    operation: 'Transfer workspace ownership',
    owner: 'Yes',
    admin: 'No',
    member: 'No',
  },
  {
    operation: 'Delete workspace',
    owner: 'Yes',
    admin: 'No',
    member: 'No',
  },
  {
    operation: 'Create another workspace',
    owner: 'Yes',
    admin: 'No',
    member: 'No',
  },
  {
    operation: 'Switch between joined workspaces',
    owner: 'Yes',
    admin: 'Yes',
    member: 'Yes',
  },
];

const crmPermissions = [
  {
    operation: 'View and manage leads',
    owner: 'Yes',
    admin: 'Yes',
    member: 'Yes',
  },
  {
    operation: 'View and manage companies',
    owner: 'Yes',
    admin: 'Yes',
    member: 'Yes',
  },
  {
    operation: 'View and manage deals',
    owner: 'Yes',
    admin: 'Yes',
    member: 'Yes',
  },
  {
    operation: 'Manage pipelines and stages',
    owner: 'Yes',
    admin: 'Yes',
    member: 'Yes',
  },
  {
    operation: 'View dashboard',
    owner: 'Yes',
    admin: 'Yes',
    member: 'Yes',
  },
  {
    operation: 'View public tasks',
    owner: 'Yes',
    admin: 'Yes',
    member: 'Yes',
  },
  {
    operation: 'View private tasks',
    owner: 'All',
    admin: 'Creator or assignee',
    member: 'Creator or assignee',
  },
  {
    operation: 'Update tasks',
    owner: 'Creator or assignee',
    admin: 'Creator or assignee',
    member: 'Creator or assignee',
  },
  {
    operation: 'Delete tasks',
    owner: 'Creator only',
    admin: 'Creator only',
    member: 'Creator only',
  },
  {
    operation: 'View activities',
    owner: 'All',
    admin: 'Excludes inaccessible private-task activities',
    member: 'Excludes inaccessible private-task activities',
  },
];

function PermissionTable({
  title,
  description,
  rows,
}: {
  title: string;
  description: string;
  rows: {
    operation: string;
    owner: string;
    admin: string;
    member: string;
  }[];
}) {
  return (
    <div>
      <div className="mb-3">
        <h4 className="text-sm font-semibold text-gray-900">{title}</h4>
        <p className="mt-1 text-xs text-gray-500">{description}</p>
      </div>

      <div className="overflow-x-auto rounded-lg border border-gray-200">
        <table className="w-full min-w-[620px] border-collapse text-left text-sm">
          <thead className="bg-gray-50">
            <tr>
              <th className="w-[40%] px-4 py-3 font-medium text-gray-600">Permission</th>
              <th className="px-4 py-3 font-medium text-gray-600">Owner</th>
              <th className="px-4 py-3 font-medium text-gray-600">Admin</th>
              <th className="px-4 py-3 font-medium text-gray-600">Member</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-gray-100">
            {rows.map((row) => (
              <tr key={row.operation} className="bg-white">
                <td className="px-4 py-3 font-medium text-gray-700">{row.operation}</td>
                <td className="px-4 py-3 text-gray-600">{row.owner}</td>
                <td className="px-4 py-3 text-gray-600">{row.admin}</td>
                <td className="px-4 py-3 text-gray-600">{row.member}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function RolesPermissionsSettings() {
  return (
    <div className="space-y-8 p-5 sm:p-6">
      <div className="flex items-start gap-3 rounded-lg border border-blue-100 bg-blue-50 p-4">
        <Info className="mt-0.5 size-5 shrink-0 text-blue-600" />
        <div>
          <p className="text-sm font-medium text-blue-900">Read-only permissions</p>
          <p className="mt-1 text-xs leading-relaxed text-blue-800">
            These permissions are enforced by the application. This section is informational; roles and permissions
            cannot be changed here.
          </p>
        </div>
      </div>

      <PermissionTable
        title="Workspace administration"
        description="Controls for managing workspace membership, invitations, and ownership."
        rows={workspacePermissions}
      />

      <PermissionTable
        title="CRM access"
        description="Access to CRM records and workspace data."
        rows={crmPermissions}
      />

      <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
        <p className="text-xs leading-relaxed text-gray-600">
          Private tasks are visible to their creator and assignee, in addition to Owners. Activities associated with
          private tasks follow the same visibility restriction for Admins and Members.
        </p>
      </div>
    </div>
  );
}
