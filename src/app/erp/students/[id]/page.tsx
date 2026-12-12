import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { isDatabaseUnavailableError } from "@/lib/db/status";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requirePermission } from "@/lib/auth/session";
import {
  canAccessStudentDocuments,
  hasNonPortalPermission,
  hasPermissionInContext,
} from "@/lib/auth/scope";
import { getAuthorizedStudentProfile } from "@/lib/services/students";
import { getStudentAttendanceProfileData } from "@/lib/services/attendance";
import { resolveAttendanceActorCapabilities } from "@/lib/services/attendance-scope";
import { isValidUuid } from "@/lib/validations/ids";
import { DatabaseUnavailableView } from "@/components/erp/DatabaseUnavailableView";
import { ForbiddenView } from "@/components/erp/ForbiddenView";
import { StudentProfileTabs } from "@/components/erp/students/StudentProfileTabs";

export default async function StudentProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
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

  const { id } = await params;
  if (!isValidUuid(id)) {
    notFound();
  }
  let result;
  try {
    result = await getAuthorizedStudentProfile(ctx, id);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  if (result.status === "NOT_FOUND") {
    notFound();
  }
  if (result.status === "FORBIDDEN") {
    return (
      <ForbiddenView
        title="Student Access Denied"
        message="You are not authorized to view this student's profile outside your branch or linked ward scope."
      />
    );
  }

  const canEditStudent = hasPermissionInContext(ctx, PERMISSIONS.STUDENTS_MANAGE);
  const canViewEnrollments =
    hasNonPortalPermission(ctx, PERMISSIONS.STUDENTS_VIEW) &&
    hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_VIEW);
  const canManageEnrollments =
    hasNonPortalPermission(ctx, PERMISSIONS.STUDENTS_MANAGE) &&
    hasNonPortalPermission(ctx, PERMISSIONS.BATCHES_VIEW);
  const canManageGuardians = hasPermissionInContext(ctx, PERMISSIONS.GUARDIANS_MANAGE);
  const canViewDocuments = canAccessStudentDocuments(
    ctx,
    {
      instituteId: result.student.instituteId,
      branchId: result.student.branchId,
      studentId: result.student.id,
    },
    ctx.instituteId
  );
  const canUploadDocuments =
    canEditStudent && hasNonPortalPermission(ctx, PERMISSIONS.DOCUMENTS_UPLOAD);
  const canArchiveDocuments =
    canEditStudent && hasNonPortalPermission(ctx, PERMISSIONS.DOCUMENTS_ARCHIVE);

  let branches: { id: string; code: string; name: string }[] = [];
  let academicYears: { id: string; code: string; name: string }[] = [];
  let courses: { id: string; code: string; title: string }[] = [];
  let batches: {
    id: string;
    branchId: string;
    courseId: string;
    code: string;
    name: string;
  }[] = [];
  let enrollmentBatches: {
    id: string;
    code: string;
    name: string;
    shift: string;
    maxCapacity: number;
    activeStudentCount: number;
    branchCode: string;
    branchName: string;
    courseCode: string;
    courseTitle: string;
    academicYearCode: string;
  }[] = [];

  if (canEditStudent || canManageEnrollments) {
    try {
      const [loadedBranches, loadedYears, loadedCourses, loadedBatches] =
        await Promise.all([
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
          prisma.academicYear.findMany({
            where: { instituteId: ctx.instituteId, isActive: true },
            select: { id: true, code: true, name: true },
            orderBy: { startDate: "desc" },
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
            select: {
              id: true,
              branchId: true,
              courseId: true,
              code: true,
              name: true,
              shift: true,
              maxCapacity: true,
              branch: { select: { code: true, name: true, isActive: true } },
              course: { select: { code: true, title: true, isActive: true } },
              academicYear: { select: { code: true, isActive: true } },
              _count: {
                select: {
                  students: {
                    where: { deletedAt: null, academicStatus: "ACTIVE" },
                  },
                },
              },
            },
            orderBy: { name: "asc" },
          }),
        ]);
      branches = loadedBranches;
      academicYears = loadedYears;
      courses = loadedCourses;
      batches = loadedBatches.map((b) => ({
        id: b.id,
        branchId: b.branchId,
        courseId: b.courseId,
        code: b.code,
        name: b.name,
      }));
      if (canManageEnrollments) {
        enrollmentBatches = loadedBatches
          .filter(
            (b) => b.branch.isActive && b.course.isActive && b.academicYear.isActive
          )
          .map((b) => ({
            id: b.id,
            code: b.code,
            name: b.name,
            shift: b.shift,
            maxCapacity: b.maxCapacity,
            activeStudentCount: b._count.students,
            branchCode: b.branch.code,
            branchName: b.branch.name,
            courseCode: b.course.code,
            courseTitle: b.course.title,
            academicYearCode: b.academicYear.code,
          }));
      }
    } catch (err) {
      if (isDatabaseUnavailableError(err)) {
        return <DatabaseUnavailableView />;
      }
      throw err;
    }
  }

  const s = result.student;
  const isFull = result.accessMode === "FULL";
  const attendanceCaps = resolveAttendanceActorCapabilities(ctx);

  let attendanceData: Awaited<ReturnType<typeof getStudentAttendanceProfileData>>;
  try {
    attendanceData = await getStudentAttendanceProfileData(ctx, s.id);
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return <DatabaseUnavailableView />;
    }
    throw err;
  }

  return (
    <div className="space-y-4">
      <Link
        href="/erp/students"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-royal-600 hover:text-navy-900"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Student Directory
      </Link>

      <StudentProfileTabs
        accessMode={result.accessMode}
        canEditStudent={canEditStudent}
        canViewEnrollments={canViewEnrollments}
        canManageEnrollments={canManageEnrollments}
        canViewAttendanceRegister={attendanceCaps.canViewStaffAttendance}
        attendance={attendanceData}
        canManageGuardians={canManageGuardians}
        canViewDocuments={canViewDocuments}
        canUploadDocuments={canUploadDocuments}
        canArchiveDocuments={canArchiveDocuments}
        branches={branches}
        academicYears={academicYears}
        courses={courses}
        batches={batches}
        enrollmentBatches={enrollmentBatches}
        student={{
          id: s.id,
          admissionNumber: s.admissionNumber,
          fullName: s.user.fullName,
          email: isFull ? s.user.email : "Restricted",
          phone: isFull ? s.phone : null,
          alternatePhone: isFull ? s.alternatePhone : null,
          dateOfBirth: isFull && s.dateOfBirth ? s.dateOfBirth.toISOString().slice(0, 10) : null,
          gender: isFull ? s.gender : null,
          address: isFull ? s.address : null,
          city: isFull ? s.city : null,
          state: isFull ? s.state : null,
          pincode: isFull ? s.pincode : null,
          previousEducation: isFull ? s.previousEducation : null,
          qualification: isFull ? s.qualification : null,
          targetExam: s.targetExam,
          academicStatus: s.academicStatus,
          admissionDate: s.admissionDate.toISOString().slice(0, 10),
          photoDocumentId: isFull ? s.photoDocumentId : null,
          branch: s.branch,
          academicYear: s.academicYear,
          course: s.course,
          batch: s.batch,
          guardians: isFull
            ? s.guardians.map((g) => ({
                id: g.id,
                relationship: g.relationship,
                isPrimaryContact: g.isPrimaryContact,
                isEmergencyContact: g.isEmergencyContact,
                receivesAlerts: g.receivesAlerts,
                guardian: {
                  id: g.guardian.id,
                  fullName: g.guardian.fullName,
                  phone: g.guardian.phone,
                  email: g.guardian.email,
                  address: g.guardian.address,
                  hasPortalAccount: Boolean(g.guardian.userId),
                },
              }))
            : [],
          enrollmentHistory: s.enrollmentHistory.map((eh) => ({
            id: eh.id,
            branchName: `${eh.branch.code} — ${eh.branch.name}`,
            academicYearCode: eh.academicYear?.code ?? null,
            courseTitle: eh.course?.title ?? null,
            batchName: eh.batch?.name ?? null,
            effectiveFrom: eh.effectiveFrom.toISOString().slice(0, 10),
            effectiveTo: eh.effectiveTo ? eh.effectiveTo.toISOString().slice(0, 10) : null,
            isCurrent: eh.isCurrent,
            status: eh.status,
            notes: eh.notes,
          })),
          statusHistory: s.statusHistory.map((sh) => ({
            id: sh.id,
            previousStatus: sh.previousStatus,
            newStatus: sh.newStatus,
            reason: sh.reason,
            changedByLabel: sh.changedBy?.fullName ?? sh.changedBy?.email ?? "System",
            changedAt: sh.changedAt.toISOString().slice(0, 16).replace("T", " "),
          })),
          documents: canViewDocuments
            ? s.documents.map((d) => ({
                ...d,
                createdAt: d.createdAt.toISOString(),
              }))
            : [],
          auditLogs: result.auditLogs.map((a) => ({
            id: a.id,
            action: a.action,
            actorEmail: a.actorEmail,
            actorRole: a.actorRole,
            createdAt: a.createdAt.toISOString().slice(0, 16).replace("T", " "),
          })),
        }}
      />
    </div>
  );
}
