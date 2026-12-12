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
import { FacultyProfileTabs } from "@/components/erp/faculty/FacultyProfileTabs";

export default async function FacultyProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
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

  const { id } = await params;
  if (!isValidUuid(id)) {
    notFound();
  }

  let faculty;
  try {
    faculty = await prisma.faculty.findUnique({
      where: { id },
      include: {
        user: { select: { fullName: true, email: true } },
        branch: { select: { id: true, code: true, name: true } },
        staff: {
          include: {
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
        },
        branchAssignments: {
          include: { branch: { select: { id: true, code: true, name: true } } },
        },
        batchAssignments: {
          include: { batch: { select: { id: true, code: true, name: true } } },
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

  if (!faculty || faculty.staff.deletedAt || faculty.instituteId !== ctx.instituteId) {
    notFound();
  }

  if (!canAccessBranch(ctx, faculty.branchId)) {
    return (
      <ForbiddenView
        title="Faculty Access Denied"
        message="You cannot inspect faculty profiles outside your authorized branch."
      />
    );
  }

  const canEdit = hasPermissionInContext(ctx, PERMISSIONS.FACULTY_MANAGE);
  const canViewDocs = hasNonPortalPermission(ctx, PERMISSIONS.DOCUMENTS_VIEW);
  const canUploadDocs =
    canEdit && hasNonPortalPermission(ctx, PERMISSIONS.DOCUMENTS_UPLOAD);
  const canArchiveDocs =
    canEdit && hasNonPortalPermission(ctx, PERMISSIONS.DOCUMENTS_ARCHIVE);
  const canViewAudit = hasNonPortalPermission(ctx, PERMISSIONS.AUDIT_VIEW);

  let branches;
  let availableBatches;
  let auditLogs;
  try {
    [branches, availableBatches, auditLogs] = await Promise.all([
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
      canEdit
        ? prisma.batch.findMany({
            where: ctx.isGlobalScope
              ? { instituteId: ctx.instituteId, isActive: true }
              : {
                  instituteId: ctx.instituteId,
                  isActive: true,
                  branchId: { in: ctx.allowedBranchIds },
                },
            select: { id: true, code: true, name: true },
            orderBy: { name: "asc" },
          })
        : Promise.resolve([]),
      canViewAudit
        ? prisma.auditLog.findMany({
            where: {
              instituteId: ctx.instituteId,
              entityType: "Faculty",
              entityId: faculty.id,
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

  const docMap = new Map<string, (typeof faculty.documents)[number]>();
  for (const d of [...faculty.documents, ...faculty.staff.documents]) {
    docMap.set(d.id, d);
  }

  return (
    <div className="space-y-4">
      <Link
        href="/erp/faculty"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 hover:text-navy-900"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Faculty Directory
      </Link>

      <FacultyProfileTabs
        branches={branches}
        availableBatches={availableBatches}
        canEdit={canEdit}
        canViewDocs={canViewDocs}
        canUploadDocs={canUploadDocs}
        canArchiveDocs={canArchiveDocs}
        faculty={{
          id: faculty.id,
          staffId: faculty.staffId,
          employeeCode: faculty.staff.employeeCode,
          fullName: faculty.user.fullName,
          email: faculty.user.email,
          phone: faculty.staff.phone ?? "",
          alternatePhone: faculty.staff.alternatePhone ?? "",
          address: faculty.staff.address ?? "",
          designation: faculty.staff.designation,
          department: faculty.staff.department ?? "Academics",
          qualifications: faculty.qualifications ?? "",
          specialization: faculty.specialization ?? "",
          subjects: faculty.subjects,
          experienceYears: faculty.experienceYears,
          joiningDate: faculty.staff.joiningDate.toISOString().slice(0, 10),
          branchId: faculty.branchId,
          branchLabel: `${faculty.branch.code} — ${faculty.branch.name}`,
          employmentType: faculty.staff.employmentType,
          status: faculty.staff.status,
          bioPublic: faculty.bioPublic ?? "",
          isFeaturedPublic: faculty.isFeaturedPublic,
          photoDocumentId: canViewDocs ? faculty.staff.photoDocumentId : null,
          assignedBranches: faculty.branchAssignments.map((ba) => ({
            id: ba.branch.id,
            code: ba.branch.code,
            name: ba.branch.name,
            isPrimary: ba.isPrimary,
          })),
          assignedBatches: faculty.batchAssignments.map((bt) => ({
            id: bt.batch.id,
            code: bt.batch.code,
            name: bt.batch.name,
            subject: bt.subject,
          })),
          documents: canViewDocs
            ? Array.from(docMap.values()).map((d) => ({
                ...d,
                createdAt: d.createdAt.toISOString(),
              }))
            : [],
          statusHistory: faculty.staff.statusHistory.map((sh) => ({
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
