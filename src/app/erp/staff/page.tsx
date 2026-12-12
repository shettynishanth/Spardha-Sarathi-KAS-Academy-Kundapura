import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import {
  buildBranchScopeFilter,
  hasNonPortalPermission,
  hasPermissionInContext,
} from "@/lib/auth/scope";
import {
  parseEmploymentStatusFilter,
  parseStaffTypeFilter,
  sanitizeUuidFilter,
} from "@/lib/validations/ids";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { PrivateAvatar } from "@/components/erp/PrivateAvatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface StaffPageProps {
  searchParams: Promise<{
    search?: string;
    branchId?: string;
    staffType?: string;
    status?: string;
    sortBy?: string;
    sortOrder?: string;
    page?: string;
  }>;
}

export default async function ErpStaffPage({ searchParams }: StaffPageProps) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.STAFF_VIEW);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return <ForbiddenView message={err.message} />;
    }
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? "1") || 1);
  const pageSize = 20;
  const scopeFilter = buildBranchScopeFilter(ctx, sanitizeUuidFilter(sp.branchId));
  const safeStaffType = parseStaffTypeFilter(sp.staffType);
  const safeStatus = parseEmploymentStatusFilter(sp.status);
  const canManage = hasPermissionInContext(ctx, PERMISSIONS.STAFF_MANAGE);
  const canViewDocs = hasNonPortalPermission(ctx, PERMISSIONS.DOCUMENTS_VIEW);

  const where: Prisma.StaffWhereInput = {
    instituteId: ctx.instituteId,
    deletedAt: null,
    ...(scopeFilter.branchId ? { branchId: scopeFilter.branchId } : {}),
    ...(safeStaffType ? { staffType: safeStaffType } : {}),
    ...(safeStatus ? { status: safeStatus } : {}),
  };

  const q = sp.search?.trim();
  if (q) {
    where.OR = [
      { employeeCode: { contains: q, mode: "insensitive" } },
      { designation: { contains: q, mode: "insensitive" } },
      { department: { contains: q, mode: "insensitive" } },
      { user: { fullName: { contains: q, mode: "insensitive" } } },
      { user: { email: { contains: q, mode: "insensitive" } } },
    ];
  }

  const sortOrder = sp.sortOrder === "asc" ? "asc" : "desc";
  let orderBy: Prisma.StaffOrderByWithRelationInput = { createdAt: sortOrder };
  if (sp.sortBy === "fullName") {
    orderBy = { user: { fullName: sortOrder } };
  } else if (sp.sortBy === "employeeCode") {
    orderBy = { employeeCode: sortOrder };
  } else if (sp.sortBy === "joiningDate") {
    orderBy = { joiningDate: sortOrder };
  }

  let staffList;
  let totalCount;
  let branches;
  try {
    [staffList, totalCount, branches] = await Promise.all([
      prisma.staff.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          user: { select: { fullName: true, email: true } },
          branch: { select: { code: true, name: true } },
        },
      }),
      prisma.staff.count({ where }),
      prisma.branch.findMany({
        where: ctx.isGlobalScope
          ? { instituteId: ctx.instituteId, isActive: true }
          : {
              instituteId: ctx.instituteId,
              isActive: true,
              id: { in: ctx.allowedBranchIds },
            },
        select: { id: true, code: true, name: true },
        orderBy: { name: "asc" },
      }),
    ]);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const buildPageHref = (targetPage: number) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (v && k !== "page") p.set(k, v);
    }
    p.set("page", String(targetPage));
    return `/erp/staff?${p.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900">
            Staff Directory
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {totalCount} employee record(s) within your authorized branch scope.
          </p>
        </div>

        {canManage && (
          <Button asChild variant="accent" size="sm">
            <Link href="/erp/staff/new">
              <Plus className="h-4 w-4" />
              Register Staff
            </Link>
          </Button>
        )}
      </div>

      <form
        method="GET"
        action="/erp/staff"
        className="rounded-md border border-slate-200 bg-white p-4 shadow-sm grid gap-3 sm:grid-cols-2 lg:grid-cols-6 items-center"
      >
        <div className="relative lg:col-span-2">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <Input
            name="search"
            aria-label="Search staff by name, employee ID, or department"
            defaultValue={sp.search ?? ""}
            placeholder="Name, Emp ID, Department..."
            className="pl-9"
          />
        </div>

        <select
          name="branchId"
          aria-label="Filter staff by branch"
          defaultValue={sp.branchId ?? "ALL"}
          className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
        >
          {(ctx.isGlobalScope || branches.length > 1) && (
            <option value="ALL">
              {ctx.isGlobalScope ? "All Branches" : "All Assigned Branches"}
            </option>
          )}
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.code} — {b.name}
            </option>
          ))}
        </select>

        <select
          name="staffType"
          aria-label="Filter staff by category"
          defaultValue={sp.staffType ?? "ALL"}
          className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
        >
          <option value="ALL">All Categories</option>
          <option value="ADMIN">Admin</option>
          <option value="COUNSELOR">Counselor</option>
          <option value="ACCOUNTS">Accounts</option>
          <option value="MANAGEMENT">Management</option>
          <option value="FACULTY">Faculty</option>
        </select>

        <select
          name="status"
          aria-label="Filter staff by status"
          defaultValue={sp.status ?? "ALL"}
          className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="ON_LEAVE">On Leave</option>
          <option value="RESIGNED">Resigned</option>
          <option value="TERMINATED">Terminated</option>
        </select>

        <div className="flex gap-2">
          <Button type="submit" size="sm" className="flex-1">
            Apply
          </Button>
          <Button asChild type="button" variant="outline" size="sm">
            <Link href="/erp/staff">Reset</Link>
          </Button>
        </div>
      </form>

      <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
        {staffList.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="font-display text-base font-bold text-navy-900">
              No staff records found
            </p>
            <p className="text-sm text-slate-500">
              Register a staff member or adjust filters.
            </p>
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Staff Member</th>
                <th className="px-4 py-3">Employee ID</th>
                <th className="px-4 py-3">Department &amp; Designation</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Joining Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staffList.map((st) => (
                <tr key={st.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <PrivateAvatar
                        name={st.user.fullName}
                        photoDocumentId={canViewDocs ? st.photoDocumentId : null}
                      />
                      <div>
                        <Link
                          href={`/erp/staff/${st.id}`}
                          className="font-semibold text-navy-900 hover:text-royal-600"
                        >
                          {st.user.fullName}
                        </Link>
                        <div className="text-xs text-slate-500">{st.staffType}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-semibold text-navy-900 tabular-nums">
                    {st.employeeCode}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="font-medium text-navy-900">{st.designation}</div>
                    <div className="text-slate-500">{st.department ?? "—"}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div>{st.user.email}</div>
                    <div className="text-slate-500 tabular-nums">{st.phone ?? "—"}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{st.branch.code}</td>
                  <td className="px-4 py-3 text-xs text-slate-600 tabular-nums">
                    {st.joiningDate.toISOString().slice(0, 10)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="royal">{st.status}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/erp/staff/${st.id}`}>View</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span className="tabular-nums">
            Page {page} of {totalPages} ({totalCount} total)
          </span>
          <div className="flex gap-2">
            {page > 1 && (
              <Button asChild variant="outline" size="sm">
                <Link href={buildPageHref(page - 1)}>
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Link>
              </Button>
            )}
            {page < totalPages && (
              <Button asChild variant="outline" size="sm">
                <Link href={buildPageHref(page + 1)}>
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Link>
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
