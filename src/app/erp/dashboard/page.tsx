import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Building2,
  CalendarDays,
  GraduationCap,
  ShieldCheck,
  UserCheck,
  UserCog,
  Users,
} from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import { buildBranchScopeFilter, hasPermissionInContext } from "@/lib/auth/scope";
import { buildStudentWhereClause } from "@/lib/services/students";
import { sanitizeUuidFilter } from "@/lib/validations/ids";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default async function ErpDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ branchId?: string }>;
}) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.DASHBOARD_VIEW);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return <ForbiddenView message={err.message} />;
    }
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  const { branchId } = await searchParams;
  const safeBranchId = sanitizeUuidFilter(branchId);
  const scopeFilter = buildBranchScopeFilter(ctx, safeBranchId);
  const studentWhere = buildStudentWhereClause(ctx, { branchId: safeBranchId });

  const canViewStudents = hasPermissionInContext(ctx, PERMISSIONS.STUDENTS_VIEW);
  const canViewFaculty = hasPermissionInContext(ctx, PERMISSIONS.FACULTY_VIEW);
  const canViewStaff = hasPermissionInContext(ctx, PERMISSIONS.STAFF_VIEW);
  const canAudit = hasPermissionInContext(ctx, PERMISSIONS.AUDIT_VIEW);
  const canViewSettings = hasPermissionInContext(ctx, PERMISSIONS.SETTINGS_VIEW);
  const branchQuery = branchId && branchId !== "ALL" ? `branchId=${encodeURIComponent(branchId)}` : "";
  const withBranchQuery = (path: string) => {
    if (!branchQuery) return path;
    return path.includes("?") ? `${path}&${branchQuery}` : `${path}?${branchQuery}`;
  };

  let branchCount = 0;
  let totalStudents = 0;
  let activeStudents = 0;
  let facultyCount = 0;
  let staffCount = 0;
  let recentAdmissions: {
    id: string;
    admissionNumber: string;
    admissionDate: Date;
    academicStatus: string;
    user: { fullName: string };
    branch: { code: string };
    course: { title: string } | null;
  }[] = [];
  let currentAcademicYear: { code: string; name: string } | null = null;
  let recentAudits: {
    id: string;
    action: string;
    entityType: string;
    actorEmail: string | null;
    createdAt: Date;
  }[] = [];

  try {
    [
      branchCount,
      totalStudents,
      activeStudents,
      facultyCount,
      staffCount,
      recentAdmissions,
      currentAcademicYear,
      recentAudits,
    ] = await Promise.all([
      prisma.branch.count({
        where: ctx.isGlobalScope
          ? { instituteId: ctx.instituteId, isActive: true }
          : {
              instituteId: ctx.instituteId,
              isActive: true,
              id: { in: ctx.allowedBranchIds },
            },
      }),
      canViewStudents ? prisma.student.count({ where: studentWhere }) : Promise.resolve(0),
      canViewStudents
        ? prisma.student.count({
            where: { ...studentWhere, academicStatus: "ACTIVE" },
          })
        : Promise.resolve(0),
      canViewFaculty
        ? prisma.faculty.count({
            where: { ...scopeFilter, staff: { deletedAt: null } },
          })
        : Promise.resolve(0),
      canViewStaff
        ? prisma.staff.count({
            where: { ...scopeFilter, deletedAt: null },
          })
        : Promise.resolve(0),
      canViewStudents
        ? prisma.student.findMany({
            where: studentWhere,
            orderBy: { admissionDate: "desc" },
            take: 5,
            select: {
              id: true,
              admissionNumber: true,
              admissionDate: true,
              academicStatus: true,
              user: { select: { fullName: true } },
              branch: { select: { code: true } },
              course: { select: { title: true } },
            },
          })
        : Promise.resolve([]),
      prisma.academicYear.findFirst({
        where: { instituteId: ctx.instituteId, isCurrent: true, isActive: true },
        select: { code: true, name: true },
      }),
      canAudit
        ? prisma.auditLog.findMany({
            where: scopeFilter,
            orderBy: { createdAt: "desc" },
            take: 6,
            select: {
              id: true,
              action: true,
              entityType: true,
              actorEmail: true,
              createdAt: true,
            },
          })
        : Promise.resolve([]),
    ]);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return (
        <DatabaseUnavailableView
          title="ERP Dashboard Metrics Unavailable"
          description="Database connection is not active yet. Connect PostgreSQL and run Prisma migrations to load live Student, Faculty, Staff, Branch, and Admission metrics."
        />
      );
    }
    throw err;
  }

  const kpiCards: {
    label: string;
    value: number;
    icon: typeof Users;
    visible: boolean;
    href: string | null;
  }[] = [
    {
      label: "Total Students",
      value: totalStudents,
      icon: Users,
      visible: canViewStudents,
      href: withBranchQuery("/erp/students"),
    },
    {
      label: "Active Students",
      value: activeStudents,
      icon: UserCheck,
      visible: canViewStudents,
      href: withBranchQuery("/erp/students?status=ACTIVE"),
    },
    {
      label: "Faculty Count",
      value: facultyCount,
      icon: GraduationCap,
      visible: canViewFaculty,
      href: withBranchQuery("/erp/faculty"),
    },
    {
      label: "Staff Count",
      value: staffCount,
      icon: UserCog,
      visible: canViewStaff,
      href: withBranchQuery("/erp/staff"),
    },
    {
      label: "Active Branches",
      value: branchCount,
      icon: Building2,
      visible: true,
      href: canViewSettings ? "/erp/settings" : null,
    },
  ].filter((c) => c.visible);

  const quickActions = [
    {
      label: "Admit New Student",
      href: "/erp/students/new",
      show: hasPermissionInContext(ctx, PERMISSIONS.STUDENTS_MANAGE),
    },
    {
      label: "Register Faculty",
      href: "/erp/faculty/new",
      show: hasPermissionInContext(ctx, PERMISSIONS.FACULTY_MANAGE),
    },
    {
      label: "Register Staff",
      href: "/erp/staff/new",
      show: hasPermissionInContext(ctx, PERMISSIONS.STAFF_MANAGE),
    },
    {
      label: "View Student Directory",
      href: withBranchQuery("/erp/students"),
      show: canViewStudents,
    },
    {
      label: "Manage Branches & Roles",
      href: "/erp/settings",
      show: canViewSettings,
    },
  ].filter((q) => q.show);

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-saffron-700">
            <ShieldCheck className="h-4 w-4" />
            <span>{ctx.instituteName}</span>
          </div>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-navy-900">
            Welcome back, {ctx.fullName}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Scope:{" "}
            <strong className="text-navy-900">
              {ctx.isGlobalScope
                ? "Institute-Wide (All Branches)"
                : `${ctx.allowedBranchIds.length} Assigned Branch(es)`}
            </strong>
            {currentAcademicYear && (
              <>
                {" "}
                • Session:{" "}
                <strong className="text-navy-900">{currentAcademicYear.code}</strong>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {ctx.roles.map((r) => (
            <Badge key={r} variant="navyOutline">
              {r.replace(/_/g, " ")}
            </Badge>
          ))}
        </div>
      </div>

      {/* Real Database KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpiCards.map((card) =>
          card.href ? (
            <Link
              key={card.label}
              href={card.href}
              className="rounded-md border border-slate-200 bg-white p-5 shadow-sm hover:border-royal-600/50 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {card.label}
                </span>
                <card.icon className="h-4 w-4 text-royal-600" />
              </div>
              <div className="mt-3 font-display text-3xl font-bold text-navy-900 tabular-nums">
                {card.value}
              </div>
            </Link>
          ) : (
            <div
              key={card.label}
              className="rounded-md border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {card.label}
                </span>
                <card.icon className="h-4 w-4 text-royal-600" />
              </div>
              <div className="mt-3 font-display text-3xl font-bold text-navy-900 tabular-nums">
                {card.value}
              </div>
            </div>
          )
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Recent Admissions */}
        {canViewStudents && (
          <div className="lg:col-span-7 rounded-md border border-slate-200 bg-white p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-navy-900">
                Recent Admissions
              </h2>
              <Link
                href="/erp/students"
                className="text-xs font-semibold text-royal-600 hover:text-navy-900"
              >
                View Directory →
              </Link>
            </div>

            {recentAdmissions.length === 0 ? (
              <p className="text-sm text-slate-500 py-6">
                No student admissions recorded in your scope yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentAdmissions.map((s) => (
                  <Link
                    key={s.id}
                    href={`/erp/students/${s.id}`}
                    className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 px-2 rounded-md transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-navy-900 truncate">
                        {s.user.fullName}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        <span className="tabular-nums font-medium">
                          {s.admissionNumber}
                        </span>{" "}
                        • {s.branch.code}
                        {s.course ? ` • ${s.course.title}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-slate-400 tabular-nums hidden sm:inline">
                        {s.admissionDate.toISOString().slice(0, 10)}
                      </span>
                      <Badge variant="royal">{s.academicStatus}</Badge>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Quick Actions & Active Cycle */}
        <div
          className={`${canViewStudents ? "lg:col-span-5" : "lg:col-span-12"} space-y-6`}
        >
          <div className="rounded-md border border-slate-200 bg-white p-6 space-y-4 shadow-sm">
            <h2 className="font-display text-base font-bold text-navy-900">
              Quick Actions
            </h2>
            <div className="grid gap-2.5">
              {quickActions.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Use the sidebar navigation to view your authorized records.
                </p>
              ) : (
                quickActions.map((action) => (
                  <Button
                    key={action.href}
                    asChild
                    variant="outline"
                    className="justify-between"
                  >
                    <Link href={action.href}>
                      <span>{action.label}</span>
                      <ArrowRight className="h-4 w-4 text-saffron-600" />
                    </Link>
                  </Button>
                ))
              )}
            </div>
          </div>

          <div className="rounded-md border border-slate-200 bg-navy-900 text-white p-6 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-saffron-500">
              <CalendarDays className="h-4 w-4" />
              <span>Active Academic Cycle</span>
            </div>
            <div className="font-display text-lg font-bold">
              {currentAcademicYear?.name ?? "No Current Academic Year Set"}
            </div>
            <p className="text-xs text-slate-300">
              {canViewSettings
                ? "Branches, academic years, and user role assignments are managed under Settings."
                : "Current institute academic session tracked across enrolments and records."}
            </p>
          </div>
        </div>
      </div>

      {/* Audit Trail */}
      {canAudit && (
        <div className="rounded-md border border-slate-200 bg-white p-6 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-royal-600" />
              <h2 className="font-display text-base font-bold text-navy-900">
                Recent Administrative Audit Trail
              </h2>
            </div>
            {canViewSettings && (
              <Link
                href="/erp/settings"
                className="text-xs font-semibold text-royal-600 hover:text-navy-900"
              >
                Full Log →
              </Link>
            )}
          </div>

          {recentAudits.length === 0 ? (
            <p className="text-sm text-slate-500">
              No administrative actions have been logged yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentAudits.map((log) => (
                <div
                  key={log.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                >
                  <div>
                    <span className="font-semibold text-navy-900">{log.action}</span>
                    <span className="text-slate-500">
                      {" "}
                      • {log.entityType} • {log.actorEmail ?? "System"}
                    </span>
                  </div>
                  <span className="text-slate-400 tabular-nums shrink-0">
                    {log.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
