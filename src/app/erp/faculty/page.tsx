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
  sanitizeUuidFilter,
} from "@/lib/validations/ids";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { PrivateAvatar } from "@/components/erp/PrivateAvatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface FacultyPageProps {
  searchParams: Promise<{
    search?: string;
    branchId?: string;
    status?: string;
    sortBy?: string;
    sortOrder?: string;
    page?: string;
  }>;
}

export default async function ErpFacultyPage({ searchParams }: FacultyPageProps) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.FACULTY_VIEW);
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
  const safeStatus = parseEmploymentStatusFilter(sp.status);
  const canManage = hasPermissionInContext(ctx, PERMISSIONS.FACULTY_MANAGE);
  const canViewDocs = hasNonPortalPermission(ctx, PERMISSIONS.DOCUMENTS_VIEW);

  const where: Prisma.FacultyWhereInput = {
    instituteId: ctx.instituteId,
    ...(scopeFilter.branchId ? { branchId: scopeFilter.branchId } : {}),
    staff: {
      deletedAt: null,
      ...(safeStatus ? { status: safeStatus } : {}),
    },
  };

  const q = sp.search?.trim();
  if (q) {
    where.OR = [
      { user: { fullName: { contains: q, mode: "insensitive" } } },
      { user: { email: { contains: q, mode: "insensitive" } } },
      { staff: { employeeCode: { contains: q, mode: "insensitive" } } },
      { specialization: { contains: q, mode: "insensitive" } },
      { qualifications: { contains: q, mode: "insensitive" } },
    ];
  }

  const sortOrder = sp.sortOrder === "asc" ? "asc" : "desc";
  let orderBy: Prisma.FacultyOrderByWithRelationInput = { createdAt: sortOrder };
  if (sp.sortBy === "fullName") {
    orderBy = { user: { fullName: sortOrder } };
  } else if (sp.sortBy === "employeeCode") {
    orderBy = { staff: { employeeCode: sortOrder } };
  } else if (sp.sortBy === "experienceYears") {
    orderBy = { experienceYears: sortOrder };
  }

  let facultyList;
  let totalCount;
  let branches;
  try {
    [facultyList, totalCount, branches] = await Promise.all([
      prisma.faculty.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          user: { select: { fullName: true, email: true } },
          staff: {
            select: {
              employeeCode: true,
              designation: true,
              phone: true,
              status: true,
              photoDocumentId: true,
            },
          },
          branch: { select: { code: true, name: true } },
        },
      }),
      prisma.faculty.count({ where }),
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
    return `/erp/faculty?${p.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900">
            Faculty Directory
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {totalCount} teaching faculty record(s) within your authorized branch scope.
          </p>
        </div>

        {canManage && (
          <Button asChild variant="accent" size="sm">
            <Link href="/erp/faculty/new">
              <Plus className="h-4 w-4" />
              Register Faculty
            </Link>
          </Button>
        )}
      </div>

      {/* Filters */}
      <form
        method="GET"
        action="/erp/faculty"
        className="rounded-md border border-slate-200 bg-white p-4 shadow-sm grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-center"
      >
        <div className="relative">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <Input
            name="search"
            aria-label="Search faculty by name, employee ID, or specialization"
            defaultValue={sp.search ?? ""}
            placeholder="Name, Emp ID, Specialization..."
            className="pl-9"
          />
        </div>

        <select
          name="branchId"
          aria-label="Filter faculty by branch"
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
          name="status"
          aria-label="Filter faculty by status"
          defaultValue={sp.status ?? "ALL"}
          className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="ON_LEAVE">On Leave</option>
          <option value="RESIGNED">Resigned</option>
          <option value="TERMINATED">Terminated</option>
        </select>

        <select
          name="sortBy"
          aria-label="Sort faculty by"
          defaultValue={sp.sortBy ?? "createdAt"}
          className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
        >
          <option value="createdAt">Sort: Recently Added</option>
          <option value="fullName">Sort: Name</option>
          <option value="employeeCode">Sort: Employee ID</option>
          <option value="experienceYears">Sort: Experience</option>
        </select>

        <div className="flex gap-2">
          <Button type="submit" size="sm" className="flex-1">
            Apply
          </Button>
          <Button asChild type="button" variant="outline" size="sm">
            <Link href="/erp/faculty">Reset</Link>
          </Button>
        </div>
      </form>

      {/* Table */}
      <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
        {facultyList.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="font-display text-base font-bold text-navy-900">
              No faculty records found
            </p>
            <p className="text-sm text-slate-500">
              Register a teaching faculty member or adjust your search filters.
            </p>
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Faculty</th>
                <th className="px-4 py-3">Employee ID</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Qualification &amp; Specialization</th>
                <th className="px-4 py-3">Subjects</th>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {facultyList.map((f) => (
                <tr key={f.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <PrivateAvatar
                        name={f.user.fullName}
                        photoDocumentId={canViewDocs ? f.staff.photoDocumentId : null}
                      />
                      <div>
                        <Link
                          href={`/erp/faculty/${f.id}`}
                          className="font-semibold text-navy-900 hover:text-royal-600"
                        >
                          {f.user.fullName}
                        </Link>
                        <div className="text-xs text-slate-500">{f.staff.designation}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-semibold text-navy-900 tabular-nums">
                    {f.staff.employeeCode}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div>{f.user.email}</div>
                    <div className="text-slate-500 tabular-nums">{f.staff.phone ?? "—"}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="font-medium text-navy-900">
                      {f.qualifications ?? "—"}
                    </div>
                    <div className="text-slate-500">{f.specialization ?? "—"}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 max-w-[180px]">
                    {f.subjects.length > 0 ? f.subjects.join(", ") : "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{f.branch.code}</td>
                  <td className="px-4 py-3">
                    <Badge variant="royal">{f.staff.status}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/erp/faculty/${f.id}`}>View</Link>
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
