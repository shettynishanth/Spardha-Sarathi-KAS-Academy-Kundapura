import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import {
  canAccessBranch,
  hasNonPortalPermission,
  hasPermissionInContext,
} from "@/lib/auth/scope";
import { isValidUuid } from "@/lib/validations/ids";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { StaffProfileTabs } from "@/components/erp/staff/StaffProfileTabs";

export default async function StaffProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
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

  const { id } = await params;
  if (!isValidUuid(id)) {
    notFound();
  }

  let staff;
  try {
    staff = await prisma.staff.findUnique({
      where: { id },
      include: {
        user: { select: { fullName: true, email: true } },
        branch: { select: { id: true, code: true, name: true } },
        statusHistory: {
          include: { changedBy: { select: { fullName: true, email: true } } },
          orderBy: { changedAt: "desc" },
        },
        documents: {
          where: { status: "ACTIVE" },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            category: true,
            title: true,
            fileName: true,
            mimeType: true,
            fileSizeBytes: true,
            createdAt: true,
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

  if (!staff || staff.deletedAt || staff.instituteId !== ctx.instituteId) {
    notFound();
  }

  if (!canAccessBranch(ctx, staff.branchId)) {
    return (
      <ForbiddenView
        title="Staff Access Denied"
        message="You cannot inspect staff profiles outside your authorized branch."
      />
    );
  }

  const canEdit = hasPermissionInContext(ctx, PERMISSIONS.STAFF_MANAGE);
  const canViewDocs = hasNonPortalPermission(ctx, PERMISSIONS.DOCUMENTS_VIEW);
  const canUploadDocs =
    canEdit && hasNonPortalPermission(ctx, PERMISSIONS.DOCUMENTS_UPLOAD);
  const canArchiveDocs =
    canEdit && hasNonPortalPermission(ctx, PERMISSIONS.DOCUMENTS_ARCHIVE);
  const canViewAudit = hasNonPortalPermission(ctx, PERMISSIONS.AUDIT_VIEW);

  let branches;
  let auditLogs;
  try {
    [branches, auditLogs] = await Promise.all([
      canEdit
        ? prisma.branch.findMany({
            where: ctx.isGlobalScope
              ? { instituteId: ctx.instituteId, isActive: true }
              : {
                  instituteId: ctx.instituteId,
                  isActive: true,
                  id: { in: ctx.allowedBranchIds },
                },
            select: { id: true, code: true, name: true },
            orderBy: { name: "asc" },
          })
        : Promise.resolve([]),
      canViewAudit
        ? prisma.auditLog.findMany({
            where: {
              instituteId: ctx.instituteId,
              entityType: "Staff",
              entityId: staff.id,
            },
            orderBy: { createdAt: "desc" },
            take: 20,
            select: { id: true, action: true, actorEmail: true, createdAt: true },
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
    <div className="space-y-4">
      <Link
        href="/erp/staff"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 hover:text-navy-900"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Staff Directory
      </Link>

      <StaffProfileTabs
        branches={branches}
        canEdit={canEdit}
        canViewDocs={canViewDocs}
        canUploadDocs={canUploadDocs}
        canArchiveDocs={canArchiveDocs}
        staff={{
          id: staff.id,
          employeeCode: staff.employeeCode,
          fullName: staff.user.fullName,
          email: staff.user.email,
          phone: staff.phone ?? "",
          alternatePhone: staff.alternatePhone ?? "",
          address: staff.address ?? "",
          staffType: staff.staffType,
          department: staff.department ?? "Administration",
          designation: staff.designation,
          joiningDate: staff.joiningDate.toISOString().slice(0, 10),
          branchId: staff.branchId,
          branchLabel: `${staff.branch.code} — ${staff.branch.name}`,
          employmentType: staff.employmentType,
          status: staff.status,
          photoDocumentId: canViewDocs ? staff.photoDocumentId : null,
          documents: canViewDocs
            ? staff.documents.map((d) => ({
                ...d,
                createdAt: d.createdAt.toISOString(),
              }))
            : [],
          statusHistory: staff.statusHistory.map((sh) => ({
            id: sh.id,
            previousStatus: sh.previousStatus,
            newStatus: sh.newStatus,
            reason: sh.reason,
            changedByLabel: sh.changedBy?.fullName ?? sh.changedBy?.email ?? "System",
            changedAt: sh.changedAt.toISOString().slice(0, 16).replace("T", " "),
          })),
          auditLogs: auditLogs.map((a) => ({
            id: a.id,
            action: a.action,
            actorEmail: a.actorEmail,
            createdAt: a.createdAt.toISOString().slice(0, 16).replace("T", " "),
          })),
        }}
      />
    </div>
  );
}
