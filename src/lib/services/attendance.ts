import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  buildBranchScopeFilter,
  canAccessBranch,
  hasNonPortalPermission,
  hasPortalPermission,
  type AuthContext,
} from "@/lib/auth/scope";
import { isValidUuid, NIL_UUID } from "@/lib/validations/ids";
import {
  getTodayIsoInKolkata,
  isValidAttendanceDate,
  type AttendanceStatusType,
} from "@/lib/validations/stage4c";
import {
  buildAttendanceRecordWhereClause,
  computeAttendanceSummary,
  computeSummaryFromCounts,
  DEFAULT_LOW_ATTENDANCE_THRESHOLD,
  isEnrollmentEligibleForAttendanceDate,
  isLowAttendancePercentage,
  resolveAttendanceActorCapabilities,
  type AttendanceRegisterFilters,
} from "./attendance-scope";

export async function getAuthorizedFacultyBatchIds(
  ctx: Pick<AuthContext, "facultyId" | "instituteId">
): Promise<string[]> {
  if (!ctx.facultyId) return [];
  const rows = await prisma.facultyBatchAssignment.findMany({
    where: {
      facultyId: ctx.facultyId,
      batch: { instituteId: ctx.instituteId },
    },
    select: { batchId: true },
  });
  return rows.map((r) => r.batchId);
}

export async function getAttendanceSelectableOptions(
  ctx: AuthContext,
  options?: { activeOnly?: boolean }
) {
  const caps = resolveAttendanceActorCapabilities(ctx);
  const assignedBatchIds = caps.requiresFacultyBatchFilter
    ? await getAuthorizedFacultyBatchIds(ctx)
    : null;

  const branchWhere = ctx.isGlobalScope
    ? { instituteId: ctx.instituteId, ...(options?.activeOnly ? { isActive: true } : {}) }
    : {
        instituteId: ctx.instituteId,
        ...(options?.activeOnly ? { isActive: true } : {}),
        id: { in: ctx.allowedBranchIds },
      };

  const branchScope = buildBranchScopeFilter(ctx);
  const batchWhere: Prisma.BatchWhereInput = {
    ...branchScope,
    ...(options?.activeOnly
      ? { isActive: true, branch: { isActive: true }, course: { isActive: true }, academicYear: { isActive: true } }
      : {}),
    ...(assignedBatchIds !== null
      ? { id: { in: assignedBatchIds.length > 0 ? assignedBatchIds : [NIL_UUID] } }
      : {}),
  };

  const [branches, academicYears, courses, batches] = await Promise.all([
    prisma.branch.findMany({
      where: branchWhere,
      select: { id: true, code: true, name: true },
      orderBy: [{ isHeadquarters: "desc" }, { name: "asc" }],
    }),
    prisma.academicYear.findMany({
      where: {
        instituteId: ctx.instituteId,
        ...(options?.activeOnly ? { isActive: true } : {}),
      },
      select: {
        id: true,
        code: true,
        name: true,
        startDate: true,
        endDate: true,
        isCurrent: true,
      },
      orderBy: { startDate: "desc" },
    }),
    prisma.course.findMany({
      where: {
        instituteId: ctx.instituteId,
        ...(options?.activeOnly ? { isActive: true } : {}),
      },
      select: { id: true, code: true, title: true, vertical: true },
      orderBy: { title: "asc" },
    }),
    prisma.batch.findMany({
      where: batchWhere,
      select: {
        id: true,
        branchId: true,
        courseId: true,
        academicYearId: true,
        code: true,
        name: true,
        shift: true,
        isActive: true,
        branch: { select: { code: true, name: true } },
        course: { select: { code: true, title: true } },
        academicYear: { select: { code: true, startDate: true, endDate: true } },
      },
      orderBy: [{ branch: { code: "asc" } }, { name: "asc" }],
    }),
  ]);

  return { branches, academicYears, courses, batches, assignedBatchIds };
}

export async function getDailyBatchMarkingRoster(
  ctx: AuthContext,
  batchId: string,
  attendanceDateStr: string
) {
  const caps = resolveAttendanceActorCapabilities(ctx);
  if (!caps.canMarkAttendance) {
    return { status: "FORBIDDEN" as const, reason: "Missing attendance marking permission." };
  }
  if (!isValidUuid(batchId)) {
    return { status: "INVALID" as const, reason: "Select a valid batch cohort." };
  }

  const dateValidation = isValidAttendanceDate(attendanceDateStr);
  if (!dateValidation.valid) {
    return { status: "INVALID" as const, reason: dateValidation.reason ?? "Invalid attendance date." };
  }

  const batch = await prisma.batch.findUnique({
    where: { id: batchId },
    select: {
      id: true,
      instituteId: true,
      branchId: true,
      courseId: true,
      academicYearId: true,
      code: true,
      name: true,
      shift: true,
      isActive: true,
      branch: { select: { id: true, code: true, name: true, isActive: true } },
      course: { select: { id: true, code: true, title: true, isActive: true } },
      academicYear: {
        select: { id: true, code: true, name: true, startDate: true, endDate: true, isActive: true },
      },
    },
  });

  if (!batch || batch.instituteId !== ctx.instituteId) {
    return { status: "NOT_FOUND" as const, reason: "Batch was not found." };
  }

  if (!canAccessBranch(ctx, batch.branchId)) {
    return {
      status: "FORBIDDEN" as const,
      reason: "You are not authorized to access attendance for this branch.",
    };
  }

  if (caps.requiresFacultyBatchFilter) {
    const assigned = await getAuthorizedFacultyBatchIds(ctx);
    if (!assigned.includes(batch.id)) {
      return {
        status: "FORBIDDEN" as const,
        reason: "Faculty attendance access is restricted to assigned batches.",
      };
    }
  }

  const ayStartIso = batch.academicYear.startDate.toISOString().slice(0, 10);
  const ayEndIso = batch.academicYear.endDate.toISOString().slice(0, 10);
  if (attendanceDateStr < ayStartIso || attendanceDateStr > ayEndIso) {
    return {
      status: "INVALID" as const,
      reason: `Attendance date (${attendanceDateStr}) must fall within the batch academic session (${ayStartIso} to ${ayEndIso}).`,
    };
  }

  const dateObj = new Date(`${attendanceDateStr}T00:00:00.000Z`);

  const [session, existingRecords, candidateEnrollments] = await Promise.all([
    prisma.attendanceSession.findUnique({
      where: { batchId_attendanceDate: { batchId: batch.id, attendanceDate: dateObj } },
      select: {
        id: true,
        markedByUserId: true,
        markedByUser: { select: { fullName: true, email: true } },
        lastModifiedByUser: { select: { fullName: true, email: true } },
        lastModifiedAt: true,
        createdAt: true,
      },
    }),
    prisma.attendanceRecord.findMany({
      where: {
        instituteId: ctx.instituteId,
        batchId: batch.id,
        attendanceDate: dateObj,
      },
      select: {
        id: true,
        studentId: true,
        status: true,
        remarks: true,
        markedByUserId: true,
        markedByUser: { select: { fullName: true } },
        lastModifiedByUser: { select: { fullName: true } },
        lastCorrectionReason: true,
        lastModifiedAt: true,
        createdAt: true,
        student: {
          select: {
            id: true,
            admissionNumber: true,
            academicStatus: true,
            deletedAt: true,
            user: { select: { fullName: true } },
          },
        },
      },
    }),
    prisma.studentEnrollmentHistory.findMany({
      where: {
        batchId: batch.id,
        effectiveFrom: { lte: dateObj },
        student: { instituteId: ctx.instituteId, deletedAt: null },
      },
      select: {
        studentId: true,
        batchId: true,
        effectiveFrom: true,
        effectiveTo: true,
        isCurrent: true,
        status: true,
        student: {
          select: {
            id: true,
            admissionNumber: true,
            academicStatus: true,
            deletedAt: true,
            user: { select: { fullName: true } },
          },
        },
      },
      orderBy: [{ effectiveFrom: "desc" }],
    }),
  ]);

  const recordByStudent = new Map(existingRecords.map((r) => [r.studentId, r]));
  const enrollmentsByStudent = new Map<
    string,
    {
      student: (typeof candidateEnrollments)[number]["student"];
      history: {
        batchId: string | null;
        effectiveFrom: Date;
        effectiveTo: Date | null;
        isCurrent: boolean;
        status: string;
      }[];
    }
  >();

  for (const row of candidateEnrollments) {
    const existing = enrollmentsByStudent.get(row.studentId);
    const item = {
      batchId: row.batchId,
      effectiveFrom: row.effectiveFrom,
      effectiveTo: row.effectiveTo,
      isCurrent: row.isCurrent,
      status: row.status,
    };
    if (existing) {
      existing.history.push(item);
    } else {
      enrollmentsByStudent.set(row.studentId, {
        student: row.student,
        history: [item],
      });
    }
  }

  const rosterMap = new Map<
    string,
    {
      studentId: string;
      admissionNumber: string;
      fullName: string;
      academicStatus: string;
      existingRecordId: string | null;
      existingStatus: AttendanceStatusType | null;
      existingRemarks: string | null;
      markedByName: string | null;
      lastModifiedByName: string | null;
      lastCorrectionReason: string | null;
      lastModifiedAtIso: string | null;
    }
  >();

  for (const [studentId, bundle] of enrollmentsByStudent.entries()) {
    const existingRec = recordByStudent.get(studentId);
    const check = isEnrollmentEligibleForAttendanceDate({
      studentDeletedAt: bundle.student.deletedAt,
      studentAcademicStatus: bundle.student.academicStatus,
      targetBatchId: batch.id,
      attendanceDateStr,
      enrollmentHistory: bundle.history,
      hasExistingRecordInBatchDate: Boolean(existingRec),
    });

    if (!check.eligible) continue;

    rosterMap.set(studentId, {
      studentId,
      admissionNumber: bundle.student.admissionNumber,
      fullName: bundle.student.user.fullName,
      academicStatus: bundle.student.academicStatus,
      existingRecordId: existingRec?.id ?? null,
      existingStatus: existingRec?.status ?? null,
      existingRemarks: existingRec?.remarks ?? null,
      markedByName: existingRec?.markedByUser.fullName ?? null,
      lastModifiedByName: existingRec?.lastModifiedByUser?.fullName ?? null,
      lastCorrectionReason: existingRec?.lastCorrectionReason ?? null,
      lastModifiedAtIso: existingRec?.lastModifiedAt
        ? existingRec.lastModifiedAt.toISOString()
        : null,
    });
  }

  // Always preserve historical recorded entries even if enrollment history predates or moved
  for (const rec of existingRecords) {
    if (!rosterMap.has(rec.studentId)) {
      rosterMap.set(rec.studentId, {
        studentId: rec.studentId,
        admissionNumber: rec.student.admissionNumber,
        fullName: rec.student.user.fullName,
        academicStatus: rec.student.academicStatus,
        existingRecordId: rec.id,
        existingStatus: rec.status,
        existingRemarks: rec.remarks,
        markedByName: rec.markedByUser.fullName,
        lastModifiedByName: rec.lastModifiedByUser?.fullName ?? null,
        lastCorrectionReason: rec.lastCorrectionReason,
        lastModifiedAtIso: rec.lastModifiedAt ? rec.lastModifiedAt.toISOString() : null,
      });
    }
  }

  const roster = Array.from(rosterMap.values()).sort((a, b) =>
    a.admissionNumber.localeCompare(b.admissionNumber)
  );

  return {
    status: "OK" as const,
    batch,
    attendanceDateStr,
    session,
    roster,
    canManageCorrections: caps.canManageCorrections,
  };
}

export async function getAttendanceDashboardData(
  ctx: AuthContext,
  requestedDateStr?: string
) {
  const caps = resolveAttendanceActorCapabilities(ctx);
  if (caps.isPortalOnly || (!caps.canViewStaffAttendance && caps.canViewPortalAttendance)) {
    const portal = await getPortalAttendanceOverview(ctx);
    return { mode: "PORTAL" as const, portal };
  }

  if (!caps.canViewStaffAttendance) {
    return { mode: "FORBIDDEN" as const };
  }

  const todayIso = getTodayIsoInKolkata();
  const targetDateStr =
    requestedDateStr && isValidAttendanceDate(requestedDateStr, todayIso).valid
      ? requestedDateStr.trim()
      : todayIso;
  const targetDateObj = new Date(`${targetDateStr}T00:00:00.000Z`);

  const assignedBatchIds = caps.requiresFacultyBatchFilter
    ? await getAuthorizedFacultyBatchIds(ctx)
    : null;

  const branchScope = buildBranchScopeFilter(ctx);
  const batchWhere: Prisma.BatchWhereInput = {
    ...branchScope,
    isActive: true,
    ...(assignedBatchIds !== null
      ? { id: { in: assignedBatchIds.length > 0 ? assignedBatchIds : [NIL_UUID] } }
      : {}),
  };

  const batches = await prisma.batch.findMany({
    where: batchWhere,
    select: {
      id: true,
      code: true,
      name: true,
      shift: true,
      branchId: true,
      branch: { select: { id: true, code: true, name: true } },
      course: { select: { id: true, code: true, title: true } },
      academicYear: { select: { id: true, code: true } },
    },
    orderBy: [{ branch: { code: "asc" } }, { name: "asc" }],
  });

  const batchIds = batches.map((b) => b.id);
  const recordWhere = buildAttendanceRecordWhereClause(
    ctx,
    { date: targetDateStr },
    assignedBatchIds
  );

  type DashboardEnrollmentCandidate = {
    studentId: string;
    batchId: string | null;
    effectiveFrom: Date;
    effectiveTo: Date | null;
    isCurrent: boolean;
    status: string;
    student: { academicStatus: string; deletedAt: Date | null };
  };

  const [dayRecords, daySessions, candidateEnrollments, recentCorrections] =
    await Promise.all([
      prisma.attendanceRecord.findMany({
        where: recordWhere,
        select: {
          batchId: true,
          branchId: true,
          status: true,
        },
      }),
      prisma.attendanceSession.findMany({
        where: {
          instituteId: ctx.instituteId,
          attendanceDate: targetDateObj,
          batchId: { in: batchIds.length > 0 ? batchIds : [NIL_UUID] },
        },
        select: {
          id: true,
          batchId: true,
          markedByUser: { select: { fullName: true } },
          updatedAt: true,
        },
      }),
      batchIds.length > 0
        ? prisma.studentEnrollmentHistory.findMany({
            where: {
              batchId: { in: batchIds },
              effectiveFrom: { lte: targetDateObj },
              student: {
                instituteId: ctx.instituteId,
                deletedAt: null,
                academicStatus: "ACTIVE",
              },
            },
            select: {
              studentId: true,
              batchId: true,
              effectiveFrom: true,
              effectiveTo: true,
              isCurrent: true,
              status: true,
              student: { select: { academicStatus: true, deletedAt: true } },
            },
          })
        : Promise.resolve<DashboardEnrollmentCandidate[]>([]),
      prisma.attendanceCorrectionHistory.findMany({
        where: {
          attendanceRecord: buildAttendanceRecordWhereClause(ctx, {}, assignedBatchIds),
        },
        orderBy: { correctedAt: "desc" },
        take: 6,
        select: {
          id: true,
          attendanceRecordId: true,
          previousStatus: true,
          newStatus: true,
          reason: true,
          correctedAt: true,
          correctedBy: { select: { fullName: true } },
          attendanceRecord: {
            select: {
              attendanceDate: true,
              student: { select: { admissionNumber: true, user: { select: { fullName: true } } } },
              batch: { select: { code: true } },
            },
          },
        },
      }),
    ]);

  // Expected eligible student count per batch (deduped per student+batch)
  const batchStudentMap = new Map<string, Map<string, DashboardEnrollmentCandidate[]>>();
  for (const row of candidateEnrollments) {
    if (!row.batchId) continue;
    let byStu = batchStudentMap.get(row.batchId);
    if (!byStu) {
      byStu = new Map();
      batchStudentMap.set(row.batchId, byStu);
    }
    const list = byStu.get(row.studentId);
    if (list) list.push(row);
    else byStu.set(row.studentId, [row]);
  }

  const expectedByBatch = new Map<string, number>();
  for (const [bId, stuMap] of batchStudentMap.entries()) {
    let count = 0;
    for (const rows of stuMap.values()) {
      const sample = rows[0];
      const eligible = isEnrollmentEligibleForAttendanceDate({
        studentDeletedAt: sample.student.deletedAt,
        studentAcademicStatus: sample.student.academicStatus,
        targetBatchId: bId,
        attendanceDateStr: targetDateStr,
        enrollmentHistory: rows.map((r) => ({
          batchId: r.batchId,
          effectiveFrom: r.effectiveFrom,
          effectiveTo: r.effectiveTo,
          isCurrent: r.isCurrent,
          status: r.status,
        })),
      });
      if (eligible.eligible) count += 1;
    }
    expectedByBatch.set(bId, count);
  }

  const sessionByBatch = new Map(daySessions.map((s) => [s.batchId, s]));
  const statusesByBatch = new Map<string, AttendanceStatusType[]>();
  const statusesByBranch = new Map<string, AttendanceStatusType[]>();
  const allStatuses: AttendanceStatusType[] = [];

  for (const rec of dayRecords) {
    allStatuses.push(rec.status);
    const bList = statusesByBatch.get(rec.batchId);
    if (bList) bList.push(rec.status);
    else statusesByBatch.set(rec.batchId, [rec.status]);

    const brList = statusesByBranch.get(rec.branchId);
    if (brList) brList.push(rec.status);
    else statusesByBranch.set(rec.branchId, [rec.status]);
  }

  const overallSummary = computeAttendanceSummary(allStatuses);
  let totalExpected = 0;
  const batchSummaries = batches.map((b) => {
    const expected = expectedByBatch.get(b.id) ?? 0;
    totalExpected += expected;
    const summary = computeAttendanceSummary(statusesByBatch.get(b.id) ?? []);
    const sess = sessionByBatch.get(b.id) ?? null;
    return {
      batchId: b.id,
      code: b.code,
      name: b.name,
      shift: b.shift,
      branchCode: b.branch.code,
      branchName: b.branch.name,
      courseCode: b.course.code,
      academicYearCode: b.academicYear.code,
      expectedStudents: expected,
      sessionMarked: Boolean(sess),
      markedByName: sess?.markedByUser.fullName ?? null,
      summary,
    };
  });

  const branchBuckets = new Map<
    string,
    { branchId: string; code: string; name: string; expected: number }
  >();
  for (const b of batches) {
    const prev = branchBuckets.get(b.branchId);
    const exp = expectedByBatch.get(b.id) ?? 0;
    if (prev) {
      prev.expected += exp;
    } else {
      branchBuckets.set(b.branchId, {
        branchId: b.branchId,
        code: b.branch.code,
        name: b.branch.name,
        expected: exp,
      });
    }
  }

  const branchSummaries = Array.from(branchBuckets.values()).map((br) => ({
    branchId: br.branchId,
    code: br.code,
    name: br.name,
    expectedStudents: br.expected,
    summary: computeAttendanceSummary(statusesByBranch.get(br.branchId) ?? []),
  }));

  return {
    mode: "STAFF" as const,
    caps,
    targetDateStr,
    totalExpected,
    overallSummary,
    batchSummaries,
    branchSummaries,
    recentCorrections,
  };
}

export async function queryAttendanceRegister(
  ctx: AuthContext,
  filters: AttendanceRegisterFilters
) {
  const caps = resolveAttendanceActorCapabilities(ctx);
  if (!caps.canViewStaffAttendance) {
    return { status: "FORBIDDEN" as const };
  }

  const assignedBatchIds = caps.requiresFacultyBatchFilter
    ? await getAuthorizedFacultyBatchIds(ctx)
    : null;

  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize ?? 25));
  const where = buildAttendanceRecordWhereClause(ctx, filters, assignedBatchIds);

  const sortOrder = filters.sortOrder === "asc" ? "asc" : "desc";
  let orderBy: Prisma.AttendanceRecordOrderByWithRelationInput[] = [
    { attendanceDate: sortOrder },
    { createdAt: "desc" },
  ];
  if (filters.sortBy === "studentName") {
    orderBy = [
      { student: { user: { fullName: sortOrder } } },
      { attendanceDate: "desc" },
    ];
  } else if (filters.sortBy === "status") {
    orderBy = [{ status: sortOrder }, { attendanceDate: "desc" }];
  } else if (filters.sortBy === "createdAt") {
    orderBy = [{ createdAt: sortOrder }];
  }

  const [items, totalCount] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        attendanceDate: true,
        status: true,
        remarks: true,
        lastCorrectionReason: true,
        lastModifiedAt: true,
        createdAt: true,
        student: {
          select: {
            id: true,
            admissionNumber: true,
            user: { select: { fullName: true } },
          },
        },
        branch: { select: { id: true, code: true, name: true } },
        academicYear: { select: { id: true, code: true } },
        course: { select: { id: true, code: true, title: true } },
        batch: { select: { id: true, code: true, name: true } },
        markedByUser: { select: { fullName: true } },
        lastModifiedByUser: { select: { fullName: true } },
        _count: { select: { correctionHistory: true } },
      },
    }),
    prisma.attendanceRecord.count({ where }),
  ]);

  return {
    status: "OK" as const,
    items,
    totalCount,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    caps,
  };
}

export async function getAuthorizedAttendanceRecordDetail(
  ctx: AuthContext,
  recordId: string
) {
  if (!isValidUuid(recordId)) {
    return { status: "NOT_FOUND" as const };
  }

  const caps = resolveAttendanceActorCapabilities(ctx);
  if (!caps.canViewStaffAttendance) {
    return { status: "FORBIDDEN" as const };
  }

  const record = await prisma.attendanceRecord.findUnique({
    where: { id: recordId },
    select: {
      id: true,
      sessionId: true,
      instituteId: true,
      branchId: true,
      academicYearId: true,
      courseId: true,
      batchId: true,
      studentId: true,
      attendanceDate: true,
      status: true,
      remarks: true,
      lastCorrectionReason: true,
      lastModifiedAt: true,
      createdAt: true,
      updatedAt: true,
      student: {
        select: {
          id: true,
          admissionNumber: true,
          academicStatus: true,
          deletedAt: true,
          user: { select: { fullName: true } },
        },
      },
      branch: { select: { id: true, code: true, name: true } },
      academicYear: { select: { id: true, code: true, name: true } },
      course: { select: { id: true, code: true, title: true } },
      batch: { select: { id: true, code: true, name: true, shift: true } },
      markedByUser: { select: { fullName: true, email: true } },
      lastModifiedByUser: { select: { fullName: true, email: true } },
      correctionHistory: {
        orderBy: { correctedAt: "desc" },
        select: {
          id: true,
          previousStatus: true,
          newStatus: true,
          previousRemarks: true,
          newRemarks: true,
          reason: true,
          correctedAt: true,
          correctedBy: { select: { fullName: true, email: true } },
        },
      },
    },
  });

  if (!record || record.instituteId !== ctx.instituteId || record.student.deletedAt) {
    return { status: "NOT_FOUND" as const };
  }

  if (!canAccessBranch(ctx, record.branchId)) {
    return { status: "FORBIDDEN" as const };
  }

  if (caps.requiresFacultyBatchFilter) {
    const assigned = await getAuthorizedFacultyBatchIds(ctx);
    if (!assigned.includes(record.batchId)) {
      return { status: "FORBIDDEN" as const };
    }
  }

  const canAudit = hasNonPortalPermission(ctx, PERMISSIONS.AUDIT_VIEW);
  const auditLogs = canAudit
    ? await prisma.auditLog.findMany({
        where: {
          instituteId: ctx.instituteId,
          OR: [
            { entityType: "AttendanceRecord", entityId: record.id },
            { entityType: "AttendanceSession", entityId: record.sessionId },
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 25,
        select: {
          id: true,
          action: true,
          actorEmail: true,
          metadata: true,
          createdAt: true,
        },
      })
    : [];

  return {
    status: "OK" as const,
    record,
    auditLogs,
    canManageCorrections: caps.canManageCorrections,
  };
}

export async function getStudentAttendanceProfileData(
  ctx: AuthContext,
  studentId: string
) {
  const caps = resolveAttendanceActorCapabilities(ctx);
  if (!caps.canViewStaffAttendance && !caps.canViewPortalAttendance) {
    return {
      canView: false as const,
      isFacultyBatchRestricted: false,
      summary: computeAttendanceSummary([]),
      monthlySummaries: [],
      batchSummaries: [],
      records: [],
    };
  }

  const isOwnOrWard =
    (ctx.roles.includes("STUDENT") && ctx.studentId === studentId) ||
    (ctx.roles.includes("PARENT") && ctx.wardStudentIds.includes(studentId));

  let facultyBatchIds: string[] | null = null;
  if (caps.requiresFacultyBatchFilter && !isOwnOrWard) {
    facultyBatchIds = await getAuthorizedFacultyBatchIds(ctx);
  }

  const records = await prisma.attendanceRecord.findMany({
    where: {
      instituteId: ctx.instituteId,
      studentId,
      ...(facultyBatchIds !== null
        ? { batchId: { in: facultyBatchIds.length > 0 ? facultyBatchIds : [NIL_UUID] } }
        : {}),
    },
    orderBy: [{ attendanceDate: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      attendanceDate: true,
      status: true,
      remarks: true,
      lastCorrectionReason: true,
      batch: { select: { id: true, code: true, name: true } },
      course: { select: { code: true, title: true } },
      markedByUser: { select: { fullName: true } },
    },
  });

  const summary = computeAttendanceSummary(records.map((r) => r.status));

  const monthlyMap = new Map<string, AttendanceStatusType[]>();
  const batchMap = new Map<
    string,
    { batchId: string; code: string; name: string; statuses: AttendanceStatusType[] }
  >();

  for (const r of records) {
    const monthKey = r.attendanceDate.toISOString().slice(0, 7);
    const mArr = monthlyMap.get(monthKey);
    if (mArr) mArr.push(r.status);
    else monthlyMap.set(monthKey, [r.status]);

    const bBucket = batchMap.get(r.batch.id);
    if (bBucket) bBucket.statuses.push(r.status);
    else {
      batchMap.set(r.batch.id, {
        batchId: r.batch.id,
        code: r.batch.code,
        name: r.batch.name,
        statuses: [r.status],
      });
    }
  }

  const monthlySummaries = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, statuses]) => ({
      month,
      summary: computeAttendanceSummary(statuses),
    }));

  const batchSummaries = Array.from(batchMap.values()).map((b) => ({
    batchId: b.batchId,
    code: b.code,
    name: b.name,
    summary: computeAttendanceSummary(b.statuses),
  }));

  return {
    canView: true as const,
    isFacultyBatchRestricted: facultyBatchIds !== null,
    summary,
    monthlySummaries,
    batchSummaries,
    records: records.map((r) => ({
      id: r.id,
      attendanceDate: r.attendanceDate.toISOString().slice(0, 10),
      status: r.status,
      remarks: r.remarks,
      lastCorrectionReason: r.lastCorrectionReason,
      batchCode: r.batch.code,
      batchName: r.batch.name,
      courseTitle: `${r.course.code} — ${r.course.title}`,
      markedByName: r.markedByUser.fullName,
    })),
  };
}

export async function getPortalAttendanceOverview(ctx: AuthContext) {
  const allowedStudentIds = new Set<string>();
  if (hasPortalPermission(ctx, "STUDENT", PERMISSIONS.ATTENDANCE_VIEW) && ctx.studentId) {
    allowedStudentIds.add(ctx.studentId);
  }
  if (hasPortalPermission(ctx, "PARENT", PERMISSIONS.ATTENDANCE_VIEW)) {
    for (const wid of ctx.wardStudentIds) {
      allowedStudentIds.add(wid);
    }
  }

  const ids = Array.from(allowedStudentIds);
  if (ids.length === 0) {
    return { students: [] };
  }

  const students = await prisma.student.findMany({
    where: {
      instituteId: ctx.instituteId,
      id: { in: ids },
      deletedAt: null,
    },
    select: {
      id: true,
      admissionNumber: true,
      user: { select: { fullName: true } },
      branch: { select: { code: true, name: true } },
      batch: { select: { code: true, name: true, shift: true } },
      attendanceRecords: {
        orderBy: [{ attendanceDate: "desc" }],
        take: 120,
        select: {
          id: true,
          attendanceDate: true,
          status: true,
          remarks: true,
          batch: { select: { code: true, name: true } },
        },
      },
    },
    orderBy: { admissionNumber: "asc" },
  });

  return {
    students: students.map((s) => {
      const summary = computeAttendanceSummary(
        s.attendanceRecords.map((r) => r.status)
      );
      const monthMap = new Map<string, AttendanceStatusType[]>();
      for (const rec of s.attendanceRecords) {
        const mk = rec.attendanceDate.toISOString().slice(0, 7);
        const arr = monthMap.get(mk);
        if (arr) arr.push(rec.status);
        else monthMap.set(mk, [rec.status]);
      }
      return {
        studentId: s.id,
        admissionNumber: s.admissionNumber,
        fullName: s.user.fullName,
        branchLabel: `${s.branch.code} — ${s.branch.name}`,
        batchLabel: s.batch ? `${s.batch.code} — ${s.batch.name}` : "Unassigned",
        summary,
        monthlySummaries: Array.from(monthMap.entries())
          .sort(([a], [b]) => b.localeCompare(a))
          .map(([month, statuses]) => ({
            month,
            summary: computeAttendanceSummary(statuses),
          })),
        records: s.attendanceRecords.map((r) => ({
          id: r.id,
          attendanceDate: r.attendanceDate.toISOString().slice(0, 10),
          status: r.status,
          remarks: r.remarks,
          batchLabel: `${r.batch.code} — ${r.batch.name}`,
        })),
      };
    }),
  };
}

export interface AttendanceReportFilters {
  branchId?: string;
  courseId?: string;
  batchId?: string;
  academicYearId?: string;
  month?: string;
  dateFrom?: string;
  dateTo?: string;
  lowThreshold?: number;
  studentPage?: number;
  studentPageSize?: number;
}

export async function getAttendanceReportsData(
  ctx: AuthContext,
  filters: AttendanceReportFilters
) {
  const caps = resolveAttendanceActorCapabilities(ctx);
  if (!caps.canViewStaffAttendance) {
    return { status: "FORBIDDEN" as const };
  }

  const assignedBatchIds = caps.requiresFacultyBatchFilter
    ? await getAuthorizedFacultyBatchIds(ctx)
    : null;

  let resolvedFrom = filters.dateFrom?.trim();
  let resolvedTo = filters.dateTo?.trim();
  const monthParam = filters.month?.trim();
  if (monthParam && /^\d{4}-\d{2}$/.test(monthParam) && !resolvedFrom && !resolvedTo) {
    const [y, m] = monthParam.split("-").map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    resolvedFrom = `${monthParam}-01`;
    resolvedTo = `${monthParam}-${String(lastDay).padStart(2, "0")}`;
  }

  const where = buildAttendanceRecordWhereClause(
    ctx,
    {
      branchId: filters.branchId,
      courseId: filters.courseId,
      batchId: filters.batchId,
      academicYearId: filters.academicYearId,
      dateFrom: resolvedFrom,
      dateTo: resolvedTo,
    },
    assignedBatchIds
  );

  // Use PostgreSQL grouped aggregations to compute reports without pulling unbounded rows
  const [statusGroups, batchGroups, studentGroups, dailyGroups] =
    await Promise.all([
      prisma.attendanceRecord.groupBy({
        by: ["status"],
        where,
        _count: { _all: true },
      }),
      prisma.attendanceRecord.groupBy({
        by: ["batchId", "status"],
        where,
        _count: { _all: true },
      }),
      prisma.attendanceRecord.groupBy({
        by: ["studentId", "status"],
        where,
        _count: { _all: true },
      }),
      prisma.attendanceRecord.groupBy({
        by: ["attendanceDate", "batchId", "status"],
        where,
        _count: { _all: true },
        orderBy: [{ attendanceDate: "desc" }],
        take: 400,
      }),
    ]);

  // Also fetch monthly counts scoped securely via lightweight select (date + status) for monthly trend
  const monthlyRows = await prisma.attendanceRecord.findMany({
    where,
    select: { attendanceDate: true, status: true },
  });

  const overallCounts = { present: 0, late: 0, absent: 0, onLeave: 0 };
  for (const g of statusGroups) {
    if (g.status === "PRESENT") overallCounts.present += g._count._all;
    else if (g.status === "LATE") overallCounts.late += g._count._all;
    else if (g.status === "ABSENT") overallCounts.absent += g._count._all;
    else if (g.status === "ON_LEAVE") overallCounts.onLeave += g._count._all;
  }
  const overallSummary = computeSummaryFromCounts(overallCounts);

  // Batch-wise report
  const batchCountsMap = new Map<
    string,
    { present: number; late: number; absent: number; onLeave: number }
  >();
  for (const g of batchGroups) {
    const entry = batchCountsMap.get(g.batchId) ?? {
      present: 0,
      late: 0,
      absent: 0,
      onLeave: 0,
    };
    if (g.status === "PRESENT") entry.present += g._count._all;
    else if (g.status === "LATE") entry.late += g._count._all;
    else if (g.status === "ABSENT") entry.absent += g._count._all;
    else if (g.status === "ON_LEAVE") entry.onLeave += g._count._all;
    batchCountsMap.set(g.batchId, entry);
  }

  const batchIds = Array.from(batchCountsMap.keys());
  const studentIds = Array.from(new Set(studentGroups.map((g) => g.studentId)));

  const [batchDocs, sessionCounts, studentDocs] = await Promise.all([
    batchIds.length > 0
      ? prisma.batch.findMany({
          where: { instituteId: ctx.instituteId, id: { in: batchIds } },
          select: {
            id: true,
            code: true,
            name: true,
            branch: { select: { code: true, name: true } },
            course: { select: { code: true, title: true } },
            academicYear: { select: { code: true } },
          },
        })
      : Promise.resolve([]),
    batchIds.length > 0
      ? prisma.attendanceSession.groupBy({
          by: ["batchId"],
          where: {
            instituteId: ctx.instituteId,
            batchId: { in: batchIds },
            ...(resolvedFrom || resolvedTo
              ? {
                  attendanceDate: {
                    ...(resolvedFrom
                      ? { gte: new Date(`${resolvedFrom}T00:00:00.000Z`) }
                      : {}),
                    ...(resolvedTo
                      ? { lte: new Date(`${resolvedTo}T00:00:00.000Z`) }
                      : {}),
                  },
                }
              : {}),
          },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    studentIds.length > 0
      ? prisma.student.findMany({
          where: { instituteId: ctx.instituteId, id: { in: studentIds } },
          select: {
            id: true,
            admissionNumber: true,
            academicStatus: true,
            user: { select: { fullName: true } },
            branch: { select: { code: true } },
            batch: { select: { code: true, name: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const batchMetaMap = new Map(batchDocs.map((b) => [b.id, b]));
  const sessionCountMap = new Map(
    sessionCounts.map((s) => [s.batchId, s._count._all])
  );
  const studentMetaMap = new Map(studentDocs.map((s) => [s.id, s]));

  const batchSummaries = batchIds
    .map((bId) => {
      const meta = batchMetaMap.get(bId);
      const counts = batchCountsMap.get(bId)!;
      return {
        batchId: bId,
        code: meta?.code ?? "—",
        name: meta?.name ?? "Unknown Batch",
        branchCode: meta?.branch.code ?? "—",
        courseTitle: meta ? `${meta.course.code} — ${meta.course.title}` : "—",
        academicYearCode: meta?.academicYear.code ?? "—",
        sessionsCount: sessionCountMap.get(bId) ?? 0,
        summary: computeSummaryFromCounts(counts),
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));

  // Monthly summary
  const monthCountsMap = new Map<
    string,
    { present: number; late: number; absent: number; onLeave: number }
  >();
  for (const row of monthlyRows) {
    const mk = row.attendanceDate.toISOString().slice(0, 7);
    const entry = monthCountsMap.get(mk) ?? {
      present: 0,
      late: 0,
      absent: 0,
      onLeave: 0,
    };
    if (row.status === "PRESENT") entry.present += 1;
    else if (row.status === "LATE") entry.late += 1;
    else if (row.status === "ABSENT") entry.absent += 1;
    else if (row.status === "ON_LEAVE") entry.onLeave += 1;
    monthCountsMap.set(mk, entry);
  }
  const monthlySummaries = Array.from(monthCountsMap.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, counts]) => ({
      month,
      summary: computeSummaryFromCounts(counts),
    }));

  // Daily batch summary
  const dailyMap = new Map<
    string,
    {
      date: string;
      batchId: string;
      present: number;
      late: number;
      absent: number;
      onLeave: number;
    }
  >();
  for (const g of dailyGroups) {
    const dStr = g.attendanceDate.toISOString().slice(0, 10);
    const key = `${dStr}::${g.batchId}`;
    const entry = dailyMap.get(key) ?? {
      date: dStr,
      batchId: g.batchId,
      present: 0,
      late: 0,
      absent: 0,
      onLeave: 0,
    };
    if (g.status === "PRESENT") entry.present += g._count._all;
    else if (g.status === "LATE") entry.late += g._count._all;
    else if (g.status === "ABSENT") entry.absent += g._count._all;
    else if (g.status === "ON_LEAVE") entry.onLeave += g._count._all;
    dailyMap.set(key, entry);
  }
  const dailyBatchSummaries = Array.from(dailyMap.values())
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 50)
    .map((d) => {
      const meta = batchMetaMap.get(d.batchId);
      return {
        date: d.date,
        batchId: d.batchId,
        batchCode: meta?.code ?? "—",
        batchName: meta?.name ?? "Unknown Batch",
        branchCode: meta?.branch.code ?? "—",
        summary: computeSummaryFromCounts(d),
      };
    });

  // Student-wise summary & Low-attendance identification
  const threshold = Math.min(
    100,
    Math.max(1, filters.lowThreshold ?? DEFAULT_LOW_ATTENDANCE_THRESHOLD)
  );
  const stuCountsMap = new Map<
    string,
    { present: number; late: number; absent: number; onLeave: number }
  >();
  for (const g of studentGroups) {
    const entry = stuCountsMap.get(g.studentId) ?? {
      present: 0,
      late: 0,
      absent: 0,
      onLeave: 0,
    };
    if (g.status === "PRESENT") entry.present += g._count._all;
    else if (g.status === "LATE") entry.late += g._count._all;
    else if (g.status === "ABSENT") entry.absent += g._count._all;
    else if (g.status === "ON_LEAVE") entry.onLeave += g._count._all;
    stuCountsMap.set(g.studentId, entry);
  }

  const allStudentSummaries = studentIds
    .map((sId) => {
      const meta = studentMetaMap.get(sId);
      const summary = computeSummaryFromCounts(stuCountsMap.get(sId)!);
      return {
        studentId: sId,
        admissionNumber: meta?.admissionNumber ?? "—",
        fullName: meta?.user.fullName ?? "Unknown Student",
        academicStatus: meta?.academicStatus ?? "ACTIVE",
        branchCode: meta?.branch.code ?? "—",
        currentBatchLabel: meta?.batch
          ? `${meta.batch.code} — ${meta.batch.name}`
          : "Unassigned / Historical",
        summary,
        isLowAttendance: isLowAttendancePercentage(
          summary.attendancePercentage,
          threshold
        ),
      };
    })
    .sort((a, b) => {
      const pa = a.summary.attendancePercentage ?? 999;
      const pb = b.summary.attendancePercentage ?? 999;
      if (pa !== pb) return pa - pb;
      return a.admissionNumber.localeCompare(b.admissionNumber);
    });

  const lowAttendanceStudents = allStudentSummaries.filter(
    (s) => s.isLowAttendance
  );

  const studentPage = Math.max(1, filters.studentPage ?? 1);
  const studentPageSize = Math.min(50, Math.max(1, filters.studentPageSize ?? 20));
  const studentTotalCount = allStudentSummaries.length;
  const studentTotalPages = Math.max(
    1,
    Math.ceil(studentTotalCount / studentPageSize)
  );
  const pagedStudents = allStudentSummaries.slice(
    (studentPage - 1) * studentPageSize,
    studentPage * studentPageSize
  );

  return {
    status: "OK" as const,
    caps,
    threshold,
    resolvedFrom,
    resolvedTo,
    overallSummary,
    batchSummaries,
    monthlySummaries,
    dailyBatchSummaries,
    pagedStudents,
    studentTotalCount,
    studentPage,
    studentTotalPages,
    lowAttendanceStudents,
  };
}
