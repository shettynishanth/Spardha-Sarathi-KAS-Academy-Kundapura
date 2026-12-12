import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { hasPermissionInContext } from "@/lib/auth/scope";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { Badge } from "@/components/ui/badge";
import {
  CreateAcademicYearForm,
  CreateBranchForm,
  ProvisionUserRoleForm,
} from "@/components/erp/SettingsAdminForms";

export default async function ErpSettingsPage() {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.SETTINGS_VIEW);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return <ForbiddenView message={err.message} />;
    }
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  const canManageBranches = hasPermissionInContext(ctx, PERMISSIONS.BRANCHES_MANAGE);
  const canManageSettings = hasPermissionInContext(ctx, PERMISSIONS.SETTINGS_MANAGE);
  const canManageUsers = hasPermissionInContext(ctx, PERMISSIONS.USERS_MANAGE);
  const canAudit = hasPermissionInContext(ctx, PERMISSIONS.AUDIT_VIEW);

  let institute;
  let branches;
  let academicYears;
  let users;
  let auditLogs;
  try {
    [institute, branches, academicYears, users, auditLogs] = await Promise.all([
      prisma.institute.findUnique({
        where: { id: ctx.instituteId },
      }),
      prisma.branch.findMany({
        where: ctx.isGlobalScope
          ? { instituteId: ctx.instituteId }
          : { instituteId: ctx.instituteId, id: { in: ctx.allowedBranchIds } },
        orderBy: [{ isHeadquarters: "desc" }, { code: "asc" }],
      }),
      prisma.academicYear.findMany({
        where: { instituteId: ctx.instituteId },
        orderBy: { startDate: "desc" },
      }),
      canManageUsers
        ? prisma.user.findMany({
            where: { instituteId: ctx.instituteId },
            include: {
              roleAssignments: {
                where: { isActive: true, instituteId: ctx.instituteId },
                include: {
                  role: { select: { code: true, name: true } },
                  branch: { select: { code: true } },
                },
              },
            },
            orderBy: { createdAt: "desc" },
            take: 25,
          })
        : Promise.resolve([]),
      canAudit
        ? prisma.auditLog.findMany({
            where: ctx.isGlobalScope
              ? { instituteId: ctx.instituteId }
              : {
                  instituteId: ctx.instituteId,
                  branchId: { in: ctx.allowedBranchIds },
                },
            orderBy: { createdAt: "desc" },
            take: 20,
          })
        : Promise.resolve([]),
    ]);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-navy-900">
          Institute Settings, Branches &amp; RBAC
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Multi-branch topology, academic years, user role provisioning, and security audit logs.
        </p>
      </div>

      {/* Institute Profile */}
      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-navy-900">
            Institute Record
          </h2>
          <Badge variant="royal">{institute?.code ?? "—"}</Badge>
        </div>
        <p className="text-sm font-medium text-navy-900">{institute?.name}</p>
        <p className="text-xs text-slate-500">
          {institute?.email ?? "—"} • {institute?.phone ?? "—"}
        </p>
      </div>

      {/* Branches + Academic Years */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-navy-900">
              Branches ({branches.length})
            </h2>
          </div>

          <div className="divide-y divide-slate-100">
            {branches.length === 0 ? (
              <p className="py-3 text-xs text-slate-500">
                No branches found in your authorized scope.
              </p>
            ) : (
              branches.map((b) => (
                <div key={b.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-semibold text-navy-900">
                      {b.code} — {b.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {b.city}, {b.state}
                    </div>
                  </div>
                  {b.isHeadquarters && <Badge variant="saffron">HQ</Badge>}
                </div>
              ))
            )}
          </div>

          {canManageBranches && (
            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                Add New Branch
              </h3>
              <CreateBranchForm />
            </div>
          )}
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <h2 className="font-display text-base font-bold text-navy-900">
            Academic Years ({academicYears.length})
          </h2>

          <div className="divide-y divide-slate-100">
            {academicYears.length === 0 ? (
              <p className="py-3 text-xs text-slate-500">
                No academic years configured yet.
              </p>
            ) : (
              academicYears.map((ay) => (
                <div key={ay.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-semibold text-navy-900 tabular-nums">
                      {ay.code} — {ay.name}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {ay.startDate.toISOString().slice(0, 10)} to{" "}
                      {ay.endDate.toISOString().slice(0, 10)}
                    </div>
                  </div>
                  {ay.isCurrent && <Badge variant="royal">Current</Badge>}
                </div>
              ))
            )}
          </div>

          {canManageSettings && (
            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                Add Academic Year
              </h3>
              <CreateAcademicYearForm />
            </div>
          )}
        </div>
      </div>

      {/* User & Role Assignments */}
      {canManageUsers && (
        <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-6">
          <div>
            <h2 className="font-display text-base font-bold text-navy-900">
              User Provisioning &amp; Role Assignments
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Assign any of the 9 system roles with institute-wide or branch-specific scope.
            </p>
          </div>

          <ProvisionUserRoleForm
            branches={branches.map((b) => ({
              id: b.id,
              code: b.code,
              name: b.name,
            }))}
          />

          <div className="border-t border-slate-200 pt-4 overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">User</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Assigned Roles &amp; Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-3 py-6 text-center text-xs text-slate-500">
                      No ERP users provisioned yet.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-navy-900">{u.fullName}</div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant="navyOutline">{u.status}</Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {u.roleAssignments.map((ra) => (
                            <Badge key={ra.id} variant="royal">
                              {ra.role.name}
                              {ra.branch ? ` (${ra.branch.code})` : " (Global)"}
                            </Badge>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Audit Log Viewer */}
      {canAudit && (
        <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <h2 className="font-display text-base font-bold text-navy-900">
            Security &amp; Administrative Audit Log
          </h2>
          {auditLogs.length === 0 ? (
            <p className="text-sm text-slate-500">No audit entries recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Timestamp (UTC)</th>
                    <th className="px-3 py-2">Actor</th>
                    <th className="px-3 py-2">Action</th>
                    <th className="px-3 py-2">Entity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-3 py-2 tabular-nums text-slate-500">
                        {log.createdAt.toISOString().slice(0, 19).replace("T", " ")}
                      </td>
                      <td className="px-3 py-2 text-navy-900">
                        {log.actorEmail ?? "System"}
                      </td>
                      <td className="px-3 py-2 font-semibold text-royal-700">
                        {log.action}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{log.entityType}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
