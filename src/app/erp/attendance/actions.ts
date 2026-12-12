"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { AuthorizationError, requireApiPermission } from "@/lib/auth/session";
import { canAccessBranch } from "@/lib/auth/scope";
import { recordAuditLog } from "@/lib/audit/logger";
import { DomainError, formatActionError } from "@/lib/db/status";
import { lockBatchesInTx } from "@/lib/services/enrollments";
import {
  isEnrollmentEligibleForAttendanceDate,
  resolveAttendanceActorCapabilities,
} from "@/lib/services/attendance-scope";
import {
  bulkSubmitAttendanceSchema,
  correctAttendanceRecordSchema,
  isValidAttendanceDate,
} from "@/lib/validations/stage4c";

export interface Stage4CActionState {
  ok: boolean;
  message?: string;
  sessionId?: string;
  createdCount?: number;
  correctedCount?: number;
  fieldErrors?: Record<string, string[]>;
}

function normalizeRemarks(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export async function submitBulkAttendanceAction(
  _prevState: Stage4CActionState,
  formData: FormData
): Promise<Stage4CActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.ATTENDANCE_MARK);
    const caps = resolveAttendanceActorCapabilities(ctx);
    if (!caps.canMarkAttendance) {
      throw new AuthorizationError(
        "Forbidden: missing non-portal attendance marking permission.",
        403
      );
    }

    let rawEntries: unknown = [];
    const entriesPayload = String(formData.get("entriesJson") ?? "").trim();
    if (entriesPayload) {
      try {
        rawEntries = JSON.parse(entriesPayload);
      } catch {
        return {
          ok: false,
          message: "Invalid attendance submission payload.",
        };
      }
    }

    const parsed = bulkSubmitAttendanceSchema.safeParse({
      batchId: String(formData.get("batchId") ?? ""),
      attendanceDate: String(formData.get("attendanceDate") ?? ""),
      entries: rawEntries,
      correctionReason: String(formData.get("correctionReason") ?? ""),
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted attendance submission fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;
    const dateCheck = isValidAttendanceDate(input.attendanceDate);
    if (!dateCheck.valid) {
      return {
        ok: false,
        message: dateCheck.reason ?? "Invalid attendance date.",
      };
    }

    // Reject duplicate studentId rows inside a single bulk payload
    const seenStudents = new Set<string>();
    for (const entry of input.entries) {
      if (seenStudents.has(entry.studentId)) {
        return {
          ok: false,
          message: "Duplicate student attendance entries detected in submission.",
        };
      }
      seenStudents.add(entry.studentId);
    }

    const dateObj = new Date(`${input.attendanceDate}T00:00:00.000Z`);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      // 1. Lock the target Batch row in PostgreSQL to serialize concurrent attendance writes
      const lockedBatches = await lockBatchesInTx(tx, ctx.instituteId, [
        input.batchId,
      ]);
      const lockedBatch = lockedBatches.get(input.batchId);
      if (!lockedBatch || lockedBatch.institute_id !== ctx.instituteId) {
        throw new DomainError("Selected batch was not found in your institute.");
      }

      if (!canAccessBranch(ctx, lockedBatch.branch_id)) {
        throw new AuthorizationError(
          "Forbidden: cross-branch attendance marking denied.",
          403
        );
      }

      if (caps.requiresFacultyBatchFilter) {
        if (!ctx.facultyId) {
          throw new AuthorizationError(
            "Forbidden: faculty profile is required to mark batch attendance.",
            403
          );
        }
        const assignment = await tx.facultyBatchAssignment.findUnique({
          where: {
            facultyId_batchId: {
              facultyId: ctx.facultyId,
              batchId: lockedBatch.id,
            },
          },
          select: { id: true },
        });
        if (!assignment) {
          throw new AuthorizationError(
            "Forbidden: faculty attendance marking is restricted to assigned batches.",
            403
          );
        }
      }

      // 2. Derive authoritative branch, course, and academicYear directly from DB
      const [branch, course, academicYear, existingSession, existingRecords] =
        await Promise.all([
          tx.branch.findUnique({
            where: { id: lockedBatch.branch_id },
            select: { id: true, instituteId: true, isActive: true },
          }),
          tx.course.findUnique({
            where: { id: lockedBatch.course_id },
            select: { id: true, instituteId: true, isActive: true },
          }),
          tx.academicYear.findUnique({
            where: { id: lockedBatch.academic_year_id },
            select: {
              id: true,
              instituteId: true,
              startDate: true,
              endDate: true,
              isActive: true,
            },
          }),
          tx.attendanceSession.findUnique({
            where: {
              batchId_attendanceDate: {
                batchId: lockedBatch.id,
                attendanceDate: dateObj,
              },
            },
            select: { id: true },
          }),
          tx.attendanceRecord.findMany({
            where: {
              instituteId: ctx.instituteId,
              batchId: lockedBatch.id,
              attendanceDate: dateObj,
            },
            select: {
              id: true,
              studentId: true,
              status: true,
              remarks: true,
            },
          }),
        ]);

      if (
        !branch ||
        branch.instituteId !== ctx.instituteId ||
        !course ||
        course.instituteId !== ctx.instituteId ||
        !academicYear ||
        academicYear.instituteId !== ctx.instituteId
      ) {
        throw new DomainError("Batch academic hierarchy is inconsistent.");
      }

      if (!existingSession && (!lockedBatch.is_active || !branch.isActive || !academicYear.isActive)) {
        throw new DomainError(
          "Cannot mark new attendance for an archived or inactive batch/session."
        );
      }

      const ayStartIso = academicYear.startDate.toISOString().slice(0, 10);
      const ayEndIso = academicYear.endDate.toISOString().slice(0, 10);
      if (input.attendanceDate < ayStartIso || input.attendanceDate > ayEndIso) {
        throw new DomainError(
          `Attendance date (${input.attendanceDate}) falls outside the academic year (${ayStartIso} to ${ayEndIso}).`
        );
      }

      // 3. Validate student ownership & enrollment-date eligibility for all submitted IDs
      const studentIds = input.entries.map((e) => e.studentId);
      const students = await tx.student.findMany({
        where: {
          id: { in: studentIds },
          instituteId: ctx.instituteId,
          deletedAt: null,
        },
        select: {
          id: true,
          admissionNumber: true,
          academicStatus: true,
          deletedAt: true,
          enrollmentHistory: {
            where: { batchId: lockedBatch.id },
            select: {
              batchId: true,
              effectiveFrom: true,
              effectiveTo: true,
              isCurrent: true,
              status: true,
            },
          },
        },
      });

      const studentMap = new Map(students.map((s) => [s.id, s]));
      const existingByStudent = new Map(
        existingRecords.map((r) => [r.studentId, r])
      );

      const toCreate: {
        studentId: string;
        status: (typeof input.entries)[number]["status"];
        remarks: string | null;
      }[] = [];

      const toCorrect: {
        recordId: string;
        studentId: string;
        previousStatus: (typeof input.entries)[number]["status"];
        newStatus: (typeof input.entries)[number]["status"];
        previousRemarks: string | null;
        newRemarks: string | null;
      }[] = [];

      for (const entry of input.entries) {
        const student = studentMap.get(entry.studentId);
        if (!student) {
          throw new DomainError(
            "One or more selected students were not found in your institute."
          );
        }

        const existingRec = existingByStudent.get(entry.studentId);
        const eligibility = isEnrollmentEligibleForAttendanceDate({
          studentDeletedAt: student.deletedAt,
          studentAcademicStatus: student.academicStatus,
          targetBatchId: lockedBatch.id,
          attendanceDateStr: input.attendanceDate,
          enrollmentHistory: student.enrollmentHistory,
          hasExistingRecordInBatchDate: Boolean(existingRec),
        });

        if (!eligibility.eligible) {
          throw new DomainError(
            `${student.admissionNumber}: ${eligibility.reason ?? "Ineligible for attendance on this date."}`
          );
        }

        const normRemarks = normalizeRemarks(entry.remarks);
        if (!existingRec) {
          toCreate.push({
            studentId: entry.studentId,
            status: entry.status,
            remarks: normRemarks,
          });
        } else {
          const prevRemarks = normalizeRemarks(existingRec.remarks);
          if (existingRec.status !== entry.status || prevRemarks !== normRemarks) {
            toCorrect.push({
              recordId: existingRec.id,
              studentId: entry.studentId,
              previousStatus: existingRec.status,
              newStatus: entry.status,
              previousRemarks: prevRemarks,
              newRemarks: normRemarks,
            });
          }
        }
      }

      if (toCreate.length === 0 && toCorrect.length === 0) {
        return {
          noOp: true as const,
          sessionId: existingSession?.id ?? null,
          batch: lockedBatch,
          createdCount: 0,
          correctedCount: 0,
          affectedStudentIds: [] as string[],
        };
      }

      // 4. Enforce attendance:manage & correction reason if any existing record is modified
      const reason = input.correctionReason?.trim() ?? "";
      if (toCorrect.length > 0) {
        if (!caps.canManageCorrections) {
          throw new AuthorizationError(
            "Forbidden: attendance:manage permission is required to modify already-recorded attendance.",
            403
          );
        }
        if (reason.length < 3) {
          throw new DomainError(
            "A correction reason (minimum 3 characters) is required when editing existing attendance records."
          );
        }
      }

      // 5. Ensure AttendanceSession exists (authoritative DB foreign keys only)
      let sessionId: string;
      if (existingSession) {
        sessionId = existingSession.id;
        await tx.attendanceSession.update({
          where: { id: sessionId },
          data: {
            lastModifiedByUserId: ctx.userId,
            lastModifiedAt: now,
          },
        });
      } else {
        const createdSession = await tx.attendanceSession.create({
          data: {
            instituteId: ctx.instituteId,
            branchId: lockedBatch.branch_id,
            academicYearId: lockedBatch.academic_year_id,
            courseId: lockedBatch.course_id,
            batchId: lockedBatch.id,
            attendanceDate: dateObj,
            markedByUserId: ctx.userId,
            markedByFacultyId: ctx.facultyId ?? null,
          },
          select: { id: true },
        });
        sessionId = createdSession.id;
      }

      if (toCreate.length > 0) {
        await tx.attendanceRecord.createMany({
          data: toCreate.map((item) => ({
            sessionId,
            instituteId: ctx.instituteId,
            branchId: lockedBatch.branch_id,
            academicYearId: lockedBatch.academic_year_id,
            courseId: lockedBatch.course_id,
            batchId: lockedBatch.id,
            studentId: item.studentId,
            attendanceDate: dateObj,
            status: item.status,
            remarks: item.remarks,
            markedByUserId: ctx.userId,
          })),
        });
      }

      for (const corr of toCorrect) {
        await tx.attendanceRecord.update({
          where: { id: corr.recordId },
          data: {
            status: corr.newStatus,
            remarks: corr.newRemarks,
            lastModifiedByUserId: ctx.userId,
            lastCorrectionReason: reason,
            lastModifiedAt: now,
          },
        });

        await tx.attendanceCorrectionHistory.create({
          data: {
            attendanceRecordId: corr.recordId,
            previousStatus: corr.previousStatus,
            newStatus: corr.newStatus,
            previousRemarks: corr.previousRemarks,
            newRemarks: corr.newRemarks,
            reason,
            correctedById: ctx.userId,
            correctedAt: now,
          },
        });
      }

      return {
        noOp: false as const,
        sessionId,
        batch: lockedBatch,
        createdCount: toCreate.length,
        correctedCount: toCorrect.length,
        reason: toCorrect.length > 0 ? reason : undefined,
        affectedStudentIds: [
          ...toCreate.map((i) => i.studentId),
          ...toCorrect.map((i) => i.studentId),
        ],
      };
    });

    if (result.noOp) {
      return {
        ok: true,
        sessionId: result.sessionId ?? undefined,
        createdCount: 0,
        correctedCount: 0,
        message: "No new attendance entries or changes were detected.",
      };
    }

    if (result.createdCount > 0) {
      await recordAuditLog({
        ctx,
        branchId: result.batch.branch_id,
        action:
          result.createdCount === 1
            ? "ATTENDANCE_MARKED"
            : "ATTENDANCE_BULK_MARKED",
        entityType: "AttendanceSession",
        entityId: result.sessionId,
        metadata: {
          batchId: result.batch.id,
          batchCode: result.batch.code,
          attendanceDate: input.attendanceDate,
          createdCount: result.createdCount,
        },
      });
    }

    if (result.correctedCount > 0) {
      await recordAuditLog({
        ctx,
        branchId: result.batch.branch_id,
        action: "ATTENDANCE_CORRECTED",
        entityType: "AttendanceSession",
        entityId: result.sessionId,
        metadata: {
          batchId: result.batch.id,
          batchCode: result.batch.code,
          attendanceDate: input.attendanceDate,
          correctedCount: result.correctedCount,
          reason: result.reason,
        },
      });
    }

    revalidatePath("/erp/attendance");
    revalidatePath("/erp/attendance/mark");
    revalidatePath("/erp/attendance/register");
    revalidatePath("/erp/attendance/reports");
    revalidatePath("/erp/dashboard");
    for (const sId of result.affectedStudentIds) {
      revalidatePath(`/erp/students/${sId}`);
    }

    const parts: string[] = [];
    if (result.createdCount > 0) {
      parts.push(`marked ${result.createdCount} student(s)`);
    }
    if (result.correctedCount > 0) {
      parts.push(`corrected ${result.correctedCount} record(s)`);
    }

    return {
      ok: true,
      sessionId: result.sessionId,
      createdCount: result.createdCount,
      correctedCount: result.correctedCount,
      message: `Saved attendance for ${result.batch.code} (${input.attendanceDate}): ${parts.join(" and ")}.`,
    };
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      (err as { code?: unknown }).code === "P2002"
    ) {
      return {
        ok: false,
        message:
          "Attendance for this student or batch on the selected date was concurrently recorded. Refresh to view the latest records.",
      };
    }
    return {
      ok: false,
      message: formatActionError(err, "Failed to save batch attendance."),
    };
  }
}

export async function correctAttendanceRecordAction(
  _prevState: Stage4CActionState,
  formData: FormData
): Promise<Stage4CActionState> {
  try {
    const ctx = await requireApiPermission(PERMISSIONS.ATTENDANCE_MANAGE);
    const caps = resolveAttendanceActorCapabilities(ctx);
    if (!caps.canManageCorrections) {
      throw new AuthorizationError(
        "Forbidden: missing non-portal attendance:manage permission.",
        403
      );
    }

    const parsed = correctAttendanceRecordSchema.safeParse({
      recordId: String(formData.get("recordId") ?? ""),
      status: String(formData.get("status") ?? ""),
      remarks: String(formData.get("remarks") ?? ""),
      reason: String(formData.get("reason") ?? ""),
    });

    if (!parsed.success) {
      return {
        ok: false,
        message: "Please fix the highlighted correction fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const input = parsed.data;
    const normalizedRemarks = normalizeRemarks(input.remarks);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      // Lock the target AttendanceRecord row inside transaction to prevent concurrent edit races
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id"
        FROM "attendance_records"
        WHERE "id" = ${input.recordId}::uuid
          AND "institute_id" = ${ctx.instituteId}::uuid
        FOR UPDATE
      `;

      if (!locked[0]) {
        throw new DomainError("Attendance record was not found.");
      }

      const record = await tx.attendanceRecord.findUnique({
        where: { id: input.recordId },
        select: {
          id: true,
          sessionId: true,
          instituteId: true,
          branchId: true,
          batchId: true,
          studentId: true,
          attendanceDate: true,
          status: true,
          remarks: true,
          student: { select: { admissionNumber: true, deletedAt: true } },
          batch: { select: { code: true } },
        },
      });

      if (
        !record ||
        record.instituteId !== ctx.instituteId ||
        record.student.deletedAt
      ) {
        throw new DomainError("Attendance record was not found.");
      }

      if (!canAccessBranch(ctx, record.branchId)) {
        throw new AuthorizationError(
          "Forbidden: cross-branch attendance correction denied.",
          403
        );
      }

      if (caps.requiresFacultyBatchFilter) {
        if (!ctx.facultyId) {
          throw new AuthorizationError(
            "Forbidden: faculty assignment required.",
            403
          );
        }
        const assigned = await tx.facultyBatchAssignment.findUnique({
          where: {
            facultyId_batchId: {
              facultyId: ctx.facultyId,
              batchId: record.batchId,
            },
          },
          select: { id: true },
        });
        if (!assigned) {
          throw new AuthorizationError(
            "Forbidden: faculty access is restricted to assigned batches.",
            403
          );
        }
      }

      const prevRemarks = normalizeRemarks(record.remarks);
      if (record.status === input.status && prevRemarks === normalizedRemarks) {
        throw new DomainError(
          "No change detected in attendance status or remarks."
        );
      }

      await tx.attendanceRecord.update({
        where: { id: record.id },
        data: {
          status: input.status,
          remarks: normalizedRemarks,
          lastModifiedByUserId: ctx.userId,
          lastCorrectionReason: input.reason,
          lastModifiedAt: now,
        },
      });

      await tx.attendanceSession.update({
        where: { id: record.sessionId },
        data: {
          lastModifiedByUserId: ctx.userId,
          lastModifiedAt: now,
        },
      });

      await tx.attendanceCorrectionHistory.create({
        data: {
          attendanceRecordId: record.id,
          previousStatus: record.status,
          newStatus: input.status,
          previousRemarks: prevRemarks,
          newRemarks: normalizedRemarks,
          reason: input.reason,
          correctedById: ctx.userId,
          correctedAt: now,
        },
      });

      return record;
    });

    await recordAuditLog({
      ctx,
      branchId: result.branchId,
      action: "ATTENDANCE_CORRECTED",
      entityType: "AttendanceRecord",
      entityId: result.id,
      metadata: {
        sessionId: result.sessionId,
        studentId: result.studentId,
        admissionNumber: result.student.admissionNumber,
        batchCode: result.batch.code,
        attendanceDate: result.attendanceDate.toISOString().slice(0, 10),
        previousStatus: result.status,
        newStatus: input.status,
        reason: input.reason,
      },
    });

    revalidatePath("/erp/attendance");
    revalidatePath("/erp/attendance/mark");
    revalidatePath("/erp/attendance/register");
    revalidatePath(`/erp/attendance/${result.id}`);
    revalidatePath("/erp/attendance/reports");
    revalidatePath(`/erp/students/${result.studentId}`);

    return {
      ok: true,
      correctedCount: 1,
      message: `Updated attendance for ${result.student.admissionNumber} to ${input.status} with immutable correction log.`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Failed to update attendance record."),
    };
  }
}
