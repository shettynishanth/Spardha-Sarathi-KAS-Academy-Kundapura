import Link from "next/link";
import type { StudentStatus } from "@prisma/client";
import { Download, Plus, Search, ChevronLeft, ChevronRight } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { hasPermissionInContext } from "@/lib/auth/scope";
import { sanitizeUuidFilter } from "@/lib/validations/ids";
import {
  queryStudentDirectory,
  resolveStudentProfileAccessMode,
} from "@/lib/services/students";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { PrivateAvatar } from "@/components/erp/PrivateAvatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface StudentsPageProps {
  searchParams: Promise<{
    search?: string;
    branchId?: string;
    courseId?: string;
    batchId?: string;
    academicYearId?: string;
    status?: string;
    sortBy?: string;
    sortOrder?: string;
    page?: string;
  }>;
}

const STATUS_BADGE_VARIANT: Record<
  StudentStatus,
  "royal" | "neutral" | "gold" | "saffron" | "navyOutline"
> = {
  ACTIVE: "royal",
  INACTIVE: "neutral",
  COMPLETED: "gold",
  TRANSFERRED: "navyOutline",
  SUSPENDED: "saffron",
};

export default async function ErpStudentsPage({ searchParams }: StudentsPageProps) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.STUDENTS_VIEW);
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
  const statusFilter = (sp.status as StudentStatus | "ALL") || "ALL";
  const sortBy =
    (sp.sortBy as "admissionDate" | "admissionNumber" | "fullName" | "createdAt") ||
    "createdAt";
  const sortOrder = sp.sortOrder === "asc" ? "asc" : "desc";

  const canManageStudents = hasPermissionInContext(ctx, PERMISSIONS.STUDENTS_MANAGE);
  const isStaffActor = ctx.roles.some((r) => r !== "STUDENT" && r !== "PARENT");
  const accessMode = resolveStudentProfileAccessMode(ctx);

  const branchWhere = ctx.isGlobalScope
    ? { instituteId: ctx.instituteId, isActive: true }
    : {
        instituteId: ctx.instituteId,
        isActive: true,
        id: { in: ctx.allowedBranchIds },
      };

  let directory;
  let branches;
  let courses;
  let batches;
  let academicYears;
  try {
    [directory, branches, courses, batches, academicYears] = await Promise.all([
      queryStudentDirectory(ctx, {
        search: sp.search,
        branchId: sanitizeUuidFilter(sp.branchId),
        courseId: sanitizeUuidFilter(sp.courseId),
        batchId: sanitizeUuidFilter(sp.batchId),
        academicYearId: sanitizeUuidFilter(sp.academicYearId),
        status: statusFilter,
        sortBy,
        sortOrder,
        page,
        pageSize: 20,
      }),
      prisma.branch.findMany({
        where: branchWhere,
        select: { id: true, code: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.course.findMany({
        where: { instituteId: ctx.instituteId, isActive: true },
        select: { id: true, code: true, title: true },
        orderBy: { title: "asc" },
      }),
      prisma.batch.findMany({
        where: ctx.isGlobalScope
          ? { instituteId: ctx.instituteId, isActive: true }
          : {
              instituteId: ctx.instituteId,
              isActive: true,
              branchId: { in: ctx.allowedBranchIds },
            },
        select: { id: true, code: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.academicYear.findMany({
        where: { instituteId: ctx.instituteId, isActive: true },
        select: { id: true, code: true },
        orderBy: { startDate: "desc" },
      }),
    ]);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  const exportParams = new URLSearchParams();
  if (sp.search) exportParams.set("search", sp.search);
  if (sp.branchId) exportParams.set("branchId", sp.branchId);
  if (sp.courseId) exportParams.set("courseId", sp.courseId);
  if (sp.batchId) exportParams.set("batchId", sp.batchId);
  if (sp.academicYearId) exportParams.set("academicYearId", sp.academicYearId);
  if (sp.status) exportParams.set("status", sp.status);

  const buildPageHref = (targetPage: number) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (v && k !== "page") p.set(k, v);
    }
    p.set("page", String(targetPage));
    return `/erp/students?${p.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900">
            Student Directory
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Showing {directory.totalCount} authorized student record(s)
            {accessMode !== "FULL" ? " (Role-restricted projection)" : ""}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isStaffActor && (
            <Button asChild variant="outline" size="sm">
              <a href={`/api/erp/students/export?${exportParams.toString()}`}>
                <Download className="h-4 w-4" />
                Export CSV
              </a>
            </Button>
          )}
          {canManageStudents && (
            <Button asChild variant="accent" size="sm">
              <Link href="/erp/students/new">
                <Plus className="h-4 w-4" />
                New Admission
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Database Filter Form */}
      <form
        method="GET"
        action="/erp/students"
        className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-3"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              name="search"
              aria-label="Search students by name, admission number, phone, or email"
              defaultValue={sp.search ?? ""}
              placeholder="Name, Adm No, Phone, Email..."
              className="pl-9"
            />
          </div>

          <select
            name="branchId"
            aria-label="Filter students by branch"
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
            name="courseId"
            aria-label="Filter students by course"
            defaultValue={sp.courseId ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          <select
            name="batchId"
            aria-label="Filter students by batch"
            defaultValue={sp.batchId ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-center">
          <select
            name="academicYearId"
            aria-label="Filter students by academic year"
            defaultValue={sp.academicYearId ?? "ALL"}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Academic Years</option>
            {academicYears.map((ay) => (
              <option key={ay.id} value={ay.id}>
                {ay.code}
              </option>
            ))}
          </select>

          <select
            name="status"
            aria-label="Filter students by status"
            defaultValue={statusFilter}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
            <option value="COMPLETED">Completed</option>
            <option value="TRANSFERRED">Transferred</option>
            <option value="SUSPENDED">Suspended</option>
          </select>

          <select
            name="sortBy"
            aria-label="Sort students by"
            defaultValue={sortBy}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="createdAt">Sort: Recently Added</option>
            <option value="admissionDate">Sort: Admission Date</option>
            <option value="admissionNumber">Sort: Admission Number</option>
            <option value="fullName">Sort: Student Name</option>
          </select>

          <select
            name="sortOrder"
            aria-label="Sort order"
            defaultValue={sortOrder}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="desc">Order: Descending</option>
            <option value="asc">Order: Ascending</option>
          </select>

          <div className="flex gap-2">
            <Button type="submit" size="sm" className="flex-1">
              Apply
            </Button>
            <Button asChild type="button" variant="outline" size="sm">
              <Link href="/erp/students">Reset</Link>
            </Button>
          </div>
        </div>
      </form>

      {/* Directory Table */}
      <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
        {directory.items.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="font-display text-base font-bold text-navy-900">
              No matching students found
            </p>
            <p className="text-sm text-slate-500">
              Adjust search filters or admit a new student to populate this directory.
            </p>
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Admission No</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Course / Batch</th>
                <th className="px-4 py-3">Admission Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {directory.items.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <PrivateAvatar
                        name={s.user.fullName}
                        photoDocumentId={
                          accessMode === "FULL" ? s.photoDocumentId : null
                        }
                      />
                      <div>
                        <Link
                          href={`/erp/students/${s.id}`}
                          className="font-semibold text-navy-900 hover:text-royal-600"
                        >
                          {s.user.fullName}
                        </Link>
                        {accessMode === "FULL" && (
                          <div className="text-xs text-slate-500">{s.user.email}</div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-semibold text-navy-900 tabular-nums">
                    {s.admissionNumber}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 tabular-nums">
                    {accessMode === "FULL" ? s.phone ?? "—" : "Restricted"}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{s.branch.code}</td>
                  <td className="px-4 py-3">
                    <div className="text-xs font-medium text-navy-900">
                      {s.course?.title ?? "Unassigned"}
                    </div>
                    <div className="text-xs text-slate-500">
                      {s.batch?.name ?? "No Batch"}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 tabular-nums">
                    {s.admissionDate.toISOString().slice(0, 10)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={STATUS_BADGE_VARIANT[s.academicStatus]}>
                      {s.academicStatus}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/erp/students/${s.id}`}>View</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {directory.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span className="tabular-nums">
            Page {directory.page} of {directory.totalPages} ({directory.totalCount} total)
          </span>
          <div className="flex gap-2">
            {directory.page > 1 && (
              <Button asChild variant="outline" size="sm">
                <Link href={buildPageHref(directory.page - 1)}>
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Link>
              </Button>
            )}
            {directory.page < directory.totalPages && (
              <Button asChild variant="outline" size="sm">
                <Link href={buildPageHref(directory.page + 1)}>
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
