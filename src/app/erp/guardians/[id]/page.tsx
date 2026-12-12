import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, MapPin, Phone, ShieldCheck } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import {
  canAccessBranch,
  hasNonPortalPermission,
} from "@/lib/auth/scope";
import { isValidUuid } from "@/lib/validations/ids";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default async function GuardianProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  let ctx;
  try {
    ctx = await requirePermission(PERMISSIONS.GUARDIANS_VIEW);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return <ForbiddenView message={err.message} />;
    }
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  const { id } = await params;
  if (!isValidUuid(id)) {
    notFound();
  }

  let guardian;
  try {
    guardian = await prisma.guardian.findUnique({
      where: { id },
      include: {
        user: { select: { email: true, status: true, lastLoginAt: true } },
        students: {
          include: {
            student: {
              select: {
                id: true,
                instituteId: true,
                branchId: true,
                admissionNumber: true,
                academicStatus: true,
                deletedAt: true,
                user: { select: { fullName: true } },
                branch: { select: { code: true, name: true } },
                course: { select: { title: true } },
              },
            },
          },
        },
      },
    });
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  if (!guardian || guardian.instituteId !== ctx.instituteId) {
    notFound();
  }

  // Enforce ward/branch authorization without cross-role permission leakage:
  // only genuine non-portal GUARDIANS_VIEW staff get branch-wide guardian visibility.
  const hasStaffGuardianAccess = hasNonPortalPermission(
    ctx,
    PERMISSIONS.GUARDIANS_VIEW
  );

  const authorizedWards = guardian.students.filter((link) => {
    if (link.student.deletedAt || link.student.instituteId !== ctx.instituteId) {
      return false;
    }
    if (hasStaffGuardianAccess) {
      return canAccessBranch(ctx, link.student.branchId);
    }
    if (ctx.roles.includes("STUDENT") && ctx.studentId === link.student.id) {
      return true;
    }
    if (
      ctx.roles.includes("PARENT") &&
      ctx.wardStudentIds.includes(link.student.id)
    ) {
      return true;
    }
    return false;
  });

  const isOwnGuardianProfile = ctx.guardianId === guardian.id;
  if (!isOwnGuardianProfile && authorizedWards.length === 0) {
    return (
      <ForbiddenView
        title="Guardian Access Denied"
        message="You are not authorized to view this guardian record."
      />
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <Link
        href="/erp/guardians"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 hover:text-navy-900"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Guardian Directory
      </Link>

      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-navy-900">
              {guardian.fullName}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Guardian ID: <span className="tabular-nums">{guardian.id}</span>
            </p>
          </div>
          {guardian.userId ? (
            <Badge variant="royal" className="gap-1">
              <ShieldCheck className="h-3.5 w-3.5" />
              Parent Portal Linked ({guardian.user?.status ?? "ACTIVE"})
            </Badge>
          ) : (
            <Badge variant="neutral">Contact Only</Badge>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3 pt-3 border-t border-slate-100 text-sm">
          <div className="flex items-center gap-2 text-slate-700">
            <Phone className="h-4 w-4 text-saffron-600 shrink-0" />
            <span className="tabular-nums font-medium">{guardian.phone}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-700">
            <Mail className="h-4 w-4 text-royal-600 shrink-0" />
            <span className="break-all">{guardian.email ?? "No email on file"}</span>
          </div>
          <div className="flex items-start gap-2 text-slate-700">
            <MapPin className="h-4 w-4 text-navy-700 shrink-0 mt-0.5" />
            <span>{guardian.address ?? "No address on file"}</span>
          </div>
        </div>
      </div>

      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <h2 className="font-display text-base font-bold text-navy-900">
          Linked Student Wards ({authorizedWards.length})
        </h2>
        {authorizedWards.length === 0 ? (
          <p className="text-sm text-slate-500">
            No active student wards linked to this guardian profile.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
          {authorizedWards.map((link) => (
            <div
              key={link.id}
              className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-navy-900">
                    {link.student.user.fullName}
                  </span>
                  <Badge variant="navyOutline">{link.relationship}</Badge>
                  {link.isPrimaryContact && <Badge variant="royal">Primary</Badge>}
                  {link.isEmergencyContact && (
                    <Badge variant="saffron">Emergency</Badge>
                  )}
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {link.student.admissionNumber} • {link.student.branch.code}
                  {link.student.course ? ` • ${link.student.course.title}` : ""}
                </div>
              </div>

              <Button asChild variant="outline" size="sm">
                <Link href={`/erp/students/${link.student.id}`}>
                  Open Student Profile
                </Link>
              </Button>
            </div>
          ))}
          </div>
        )}
      </div>
    </div>
  );
}
