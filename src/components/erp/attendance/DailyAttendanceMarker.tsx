"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Lock,
  Search,
  Users,
} from "lucide-react";
import {
  submitBulkAttendanceAction,
  type Stage4CActionState,
} from "@/app/erp/attendance/actions";
import { computeAttendanceSummary, formatAttendancePercentage } from "@/lib/services/attendance-scope";
import { ATTENDANCE_STATUS_VALUES, type AttendanceStatusType } from "@/lib/validations/stage4c";
import { AttendanceStatusBadge } from "@/components/erp/attendance/AttendanceStatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface SelectableBatchOption {
  id: string;
  branchId: string;
  courseId: string;
  academicYearId: string;
  code: string;
  name: string;
  shift: string;
  branchCode: string;
  courseCode: string;
  academicYearCode: string;
  ayStartIso: string;
  ayEndIso: string;
}

export interface RosterStudentRow {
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

interface DailyAttendanceMarkerProps {
  branches: { id: string; code: string; name: string }[];
  academicYears: { id: string; code: string; name: string; isCurrent: boolean }[];
  courses: { id: string; code: string; title: string }[];
  batches: SelectableBatchOption[];
  selectedBatch: SelectableBatchOption | null;
  attendanceDateStr: string;
  todayIso: string;
  roster: RosterStudentRow[];
  rosterError: string | null;
  sessionMeta: {
    markedByName: string;
    lastModifiedByName: string | null;
    lastModifiedAtIso: string | null;
  } | null;
  canManageCorrections: boolean;
}

const INITIAL_STATE: Stage4CActionState = { ok: false };

const STATUS_BUTTON_LABELS: Record<AttendanceStatusType, string> = {
  PRESENT: "Present",
  ABSENT: "Absent",
  LATE: "Late",
  ON_LEAVE: "Leave",
};

export function DailyAttendanceMarker({
  branches,
  academicYears,
  courses,
  batches,
  selectedBatch,
  attendanceDateStr,
  todayIso,
  roster,
  rosterError,
  sessionMeta,
  canManageCorrections,
}: DailyAttendanceMarkerProps) {
  const router = useRouter();
  const [state, action, isPending] = useActionState(
    submitBulkAttendanceAction,
    INITIAL_STATE
  );

  // Selector state
  const [branchId, setBranchId] = useState<string>(
    selectedBatch?.branchId ?? branches[0]?.id ?? ""
  );
  const [academicYearId, setAcademicYearId] = useState<string>(
    selectedBatch?.academicYearId ??
      academicYears.find((y) => y.isCurrent)?.id ??
      academicYears[0]?.id ??
      ""
  );
  const [courseId, setCourseId] = useState<string>(
    selectedBatch?.courseId ?? ""
  );
  const [batchId, setBatchId] = useState<string>(selectedBatch?.id ?? "");
  const [dateInput, setDateInput] = useState<string>(attendanceDateStr);

  // Roster editing state keyed by studentId
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [draftMap, setDraftMap] = useState<
    Record<string, { status: AttendanceStatusType | ""; remarks: string }>
  >({});
  const [correctionReason, setCorrectionReason] = useState<string>("");
  const [confirmAllAbsentOpen, setConfirmAllAbsentOpen] = useState(false);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

  // Sync draft state whenever server roster reloads
  useEffect(() => {
    const initial: Record<
      string,
      { status: AttendanceStatusType | ""; remarks: string }
    > = {};
    for (const row of roster) {
      initial[row.studentId] = {
        status: row.existingStatus ?? "",
        remarks: row.existingRemarks ?? "",
      };
    }
    setDraftMap(initial);
    setCorrectionReason("");
  }, [roster, selectedBatch?.id, attendanceDateStr]);

  useEffect(() => {
    if (state.ok) {
      setConfirmSaveOpen(false);
      setCorrectionReason("");
      router.refresh();
    }
  }, [state.ok, router]);

  const filteredBatches = useMemo(() => {
    return batches.filter((b) => {
      if (branchId && b.branchId !== branchId) return false;
      if (academicYearId && b.academicYearId !== academicYearId) return false;
      if (courseId && b.courseId !== courseId) return false;
      return true;
    });
  }, [batches, branchId, academicYearId, courseId]);

  useEffect(() => {
    if (batchId && !filteredBatches.some((b) => b.id === batchId)) {
      setBatchId(filteredBatches[0]?.id ?? "");
    } else if (!batchId && filteredBatches.length > 0) {
      setBatchId(filteredBatches[0].id);
    }
  }, [filteredBatches, batchId]);

  const handleLoadRoster = () => {
    if (!batchId || !dateInput) return;
    router.push(
      `/erp/attendance/mark?batchId=${encodeURIComponent(batchId)}&date=${encodeURIComponent(dateInput)}`
    );
  };

  const visibleRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return roster;
    return roster.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.admissionNumber.toLowerCase().includes(q)
    );
  }, [roster, searchQuery]);

  // Analyze changes vs original server state
  const changeStats = useMemo(() => {
    let newCount = 0;
    let correctedCount = 0;
    let unmarkedCount = 0;
    const markedStatuses: AttendanceStatusType[] = [];
    const payloadEntries: {
      studentId: string;
      status: AttendanceStatusType;
      remarks: string;
    }[] = [];

    for (const row of roster) {
      const draft = draftMap[row.studentId] ?? {
        status: row.existingStatus ?? "",
        remarks: row.existingRemarks ?? "",
      };
      if (draft.status) {
        markedStatuses.push(draft.status);
      } else {
        unmarkedCount += 1;
      }

      if (!row.existingRecordId) {
        if (draft.status) {
          newCount += 1;
          payloadEntries.push({
            studentId: row.studentId,
            status: draft.status,
            remarks: draft.remarks.trim(),
          });
        }
      } else {
        const origStatus = row.existingStatus;
        const origRemarks = (row.existingRemarks ?? "").trim();
        const currRemarks = draft.remarks.trim();
        if (
          draft.status &&
          (draft.status !== origStatus || currRemarks !== origRemarks)
        ) {
          correctedCount += 1;
          payloadEntries.push({
            studentId: row.studentId,
            status: draft.status,
            remarks: currRemarks,
          });
        }
      }
    }

    return {
      newCount,
      correctedCount,
      unmarkedCount,
      dirtyCount: newCount + correctedCount,
      summary: computeAttendanceSummary(markedStatuses),
      payloadEntries,
    };
  }, [roster, draftMap]);

  const setStudentStatus = (
    studentId: string,
    status: AttendanceStatusType,
    isLockedExisting: boolean
  ) => {
    if (isLockedExisting) return;
    setDraftMap((prev) => ({
      ...prev,
      [studentId]: {
        status,
        remarks: prev[studentId]?.remarks ?? "",
      },
    }));
  };

  const setStudentRemarks = (
    studentId: string,
    remarks: string,
    isLockedExisting: boolean
  ) => {
    if (isLockedExisting) return;
    setDraftMap((prev) => ({
      ...prev,
      [studentId]: {
        status: prev[studentId]?.status ?? "",
        remarks,
      },
    }));
  };

  const applyBulkStatus = (targetStatus: AttendanceStatusType) => {
    setDraftMap((prev) => {
      const next = { ...prev };
      for (const row of roster) {
        const isLockedExisting =
          Boolean(row.existingRecordId) && !canManageCorrections;
        if (isLockedExisting) continue;
        // Only apply bulk status cleanly to unmarked rows or unlocked rows
        if (!row.existingRecordId || canManageCorrections) {
          next[row.studentId] = {
            status: targetStatus,
            remarks: prev[row.studentId]?.remarks ?? row.existingRemarks ?? "",
          };
        }
      }
      return next;
    });
  };

  const needsReason = changeStats.correctedCount > 0;
  const reasonValid = !needsReason || correctionReason.trim().length >= 3;
  const canOpenSaveDialog =
    Boolean(selectedBatch) &&
    changeStats.dirtyCount > 0 &&
    reasonValid &&
    !isPending;

  return (
    <div className="space-y-6">
      {/* Batch & Date Selector */}
      <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1">
            <Label htmlFor="mark-branch">Branch</Label>
            <select
              id="mark-branch"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="">All Authorized Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="mark-ay">Academic Year</Label>
            <select
              id="mark-ay"
              value={academicYearId}
              onChange={(e) => setAcademicYearId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="">All Academic Years</option>
              {academicYears.map((ay) => (
                <option key={ay.id} value={ay.id}>
                  {ay.code}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="mark-course">Course</Label>
            <select
              id="mark-course"
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="">All Courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="mark-batch">Batch Cohort *</Label>
            <select
              id="mark-batch"
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="">
                {filteredBatches.length === 0
                  ? "No authorized batches match"
                  : "Select batch..."}
              </option>
              {filteredBatches.map((b) => (
                <option key={b.id} value={b.id}>
                  [{b.branchCode}] {b.code} — {b.name} ({b.shift})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="mark-date">Attendance Date *</Label>
            <div className="flex gap-2">
              <Input
                id="mark-date"
                type="date"
                max={todayIso}
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
              />
              <Button
                type="button"
                size="sm"
                variant="accent"
                disabled={!batchId || !dateInput}
                onClick={handleLoadRoster}
              >
                Load
              </Button>
            </div>
          </div>
        </div>
      </div>

      {state.message && (
        <div
          role={state.ok ? "status" : "alert"}
          className={`rounded-md border p-3.5 text-sm flex items-start gap-2.5 ${
            state.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {state.ok ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
          )}
          <span>{state.message}</span>
        </div>
      )}

      {rosterError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-900 flex items-start gap-2.5"
        >
          <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
          <span>{rosterError}</span>
        </div>
      )}

      {selectedBatch && !rosterError && (
        <div className="space-y-4">
          {/* Batch Session Banner + Counters */}
          <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-bold text-navy-900">
                    {selectedBatch.code} — {selectedBatch.name}
                  </h2>
                  <Badge variant="navyOutline">{selectedBatch.shift}</Badge>
                  <Badge variant="neutral" className="tabular-nums">
                    {attendanceDateStr}
                  </Badge>
                  {changeStats.dirtyCount > 0 && (
                    <Badge
                      variant="neutral"
                      className="border-amber-300 bg-amber-50 text-amber-800"
                    >
                      {changeStats.dirtyCount} Unsaved Change(s)
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  {selectedBatch.branchCode} &bull; {selectedBatch.courseCode} &bull;{" "}
                  {selectedBatch.academicYearCode}
                  {sessionMeta
                    ? ` • Originally marked by ${sessionMeta.markedByName}${
                        sessionMeta.lastModifiedByName
                          ? ` • Last modified by ${sessionMeta.lastModifiedByName}`
                          : ""
                      }`
                    : " • Not yet marked for this date"}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={roster.length === 0 || isPending}
                  onClick={() => applyBulkStatus("PRESENT")}
                >
                  Mark All Present
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="border-red-200 text-red-700 hover:bg-red-50"
                  disabled={roster.length === 0 || isPending}
                  onClick={() => setConfirmAllAbsentOpen(true)}
                >
                  Mark All Absent
                </Button>
              </div>
            </div>

            {/* Live Counters */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                <span className="text-slate-500 block">Eligible Students</span>
                <strong className="text-base text-navy-900 tabular-nums">
                  {roster.length}
                </strong>
              </div>
              <div className="rounded border border-emerald-200 bg-emerald-50/70 p-2.5">
                <span className="text-emerald-700 block">Present</span>
                <strong className="text-base text-emerald-800 tabular-nums">
                  {changeStats.summary.present}
                </strong>
              </div>
              <div className="rounded border border-red-200 bg-red-50/70 p-2.5">
                <span className="text-red-700 block">Absent</span>
                <strong className="text-base text-red-800 tabular-nums">
                  {changeStats.summary.absent}
                </strong>
              </div>
              <div className="rounded border border-amber-200 bg-amber-50/70 p-2.5">
                <span className="text-amber-800 block">Late</span>
                <strong className="text-base text-amber-900 tabular-nums">
                  {changeStats.summary.late}
                </strong>
              </div>
              <div className="rounded border border-slate-200 bg-slate-100/70 p-2.5">
                <span className="text-slate-600 block">On Leave</span>
                <strong className="text-base text-navy-900 tabular-nums">
                  {changeStats.summary.onLeave}
                </strong>
              </div>
              <div className="rounded border border-royal-600/20 bg-royal-50/70 p-2.5">
                <span className="text-royal-700 block">Attendance %</span>
                <strong className="text-base text-navy-900 tabular-nums">
                  {formatAttendancePercentage(
                    changeStats.summary.attendancePercentage
                  )}
                </strong>
              </div>
            </div>

            {!canManageCorrections &&
              roster.some((r) => Boolean(r.existingRecordId)) && (
                <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 flex items-center gap-2">
                  <Lock className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                  <span>
                    Already-recorded attendance rows are locked. Only roles with{" "}
                    <code>attendance:manage</code> may edit previously saved records.
                  </span>
                </div>
              )}

            {/* Search */}
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <Input
                aria-label="Search roster by student name or admission number"
                placeholder="Search student name or admission #..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          {/* Roster Table */}
          <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
            {roster.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <Users className="h-8 w-8 text-slate-300 mx-auto" />
                <p className="font-display text-base font-bold text-navy-900">
                  No eligible enrolled students for this batch on {attendanceDateStr}
                </p>
                <p className="text-sm text-slate-500">
                  Students must hold a date-effective active enrollment for this batch on{" "}
                  {attendanceDateStr}.
                </p>
              </div>
            ) : visibleRoster.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No students match &ldquo;{searchQuery}&rdquo;.
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Existing Record</th>
                    <th className="px-4 py-3">Mark Attendance *</th>
                    <th className="px-4 py-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRoster.map((row) => {
                    const draft = draftMap[row.studentId] ?? {
                      status: row.existingStatus ?? "",
                      remarks: row.existingRemarks ?? "",
                    };
                    const isLockedExisting =
                      Boolean(row.existingRecordId) && !canManageCorrections;

                    return (
                      <tr key={row.studentId} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-navy-900">
                            {row.fullName}
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {row.admissionNumber}
                            {row.academicStatus !== "ACTIVE"
                              ? ` • ${row.academicStatus}`
                              : ""}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {row.existingStatus ? (
                            <div className="space-y-1">
                              <AttendanceStatusBadge status={row.existingStatus} />
                              <div className="text-[11px] text-slate-500">
                                By {row.markedByName ?? "Staff"}
                                {row.lastModifiedByName
                                  ? ` • Edited by ${row.lastModifiedByName}`
                                  : ""}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">Not marked yet</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div
                            role="group"
                            aria-label={`Attendance status for ${row.fullName}`}
                            className="flex flex-wrap gap-1.5"
                          >
                            {ATTENDANCE_STATUS_VALUES.map((st) => {
                              const selected = draft.status === st;
                              const activeClass =
                                st === "PRESENT"
                                  ? "bg-emerald-600 text-white border-emerald-600"
                                  : st === "ABSENT"
                                    ? "bg-red-600 text-white border-red-600"
                                    : st === "LATE"
                                      ? "bg-amber-600 text-white border-amber-600"
                                      : "bg-slate-700 text-white border-slate-700";

                              return (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={isLockedExisting || isPending}
                                  onClick={() =>
                                    setStudentStatus(
                                      row.studentId,
                                      st,
                                      isLockedExisting
                                    )
                                  }
                                  className={`rounded px-2.5 py-1 text-xs font-medium border transition-colors disabled:opacity-55 ${
                                    selected
                                      ? activeClass
                                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                                  }`}
                                >
                                  {STATUS_BUTTON_LABELS[st]}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-4 py-3 min-w-[200px]">
                          <Input
                            aria-label={`Remarks for ${row.fullName}`}
                            value={draft.remarks}
                            maxLength={250}
                            disabled={isLockedExisting || isPending}
                            placeholder={
                              isLockedExisting
                                ? "Locked"
                                : "Optional remark (e.g., 10 min late)"
                            }
                            onChange={(e) =>
                              setStudentRemarks(
                                row.studentId,
                                e.target.value,
                                isLockedExisting
                              )
                            }
                            className="h-9 text-xs"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Correction Reason & Save Footer */}
          {roster.length > 0 && (
            <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              {needsReason && (
                <div className="space-y-1.5">
                  <Label htmlFor="bulk-correction-reason">
                    Correction Reason (Required when editing existing records) *
                  </Label>
                  <Input
                    id="bulk-correction-reason"
                    value={correctionReason}
                    maxLength={300}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                    placeholder="Explain why previously saved attendance records are being modified (min 3 characters)..."
                  />
                  {!reasonValid && (
                    <p className="text-xs text-red-600">
                      Enter at least 3 characters for the correction audit reason.
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-600">
                  Policy: Attendance % = (Present + Late) / (Present + Absent + Late) × 100
                  (On Leave excluded).{" "}
                  {changeStats.unmarkedCount > 0 && (
                    <span className="text-amber-700 font-medium">
                      {changeStats.unmarkedCount} student(s) currently unmarked.
                    </span>
                  )}
                </p>

                <Button
                  type="button"
                  variant="accent"
                  disabled={!canOpenSaveDialog}
                  onClick={() => setConfirmSaveOpen(true)}
                >
                  <ClipboardCheck className="h-4 w-4" />
                  Review &amp; Save Attendance ({changeStats.dirtyCount})
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Confirm Mark All Absent Dialog */}
      <Dialog open={confirmAllAbsentOpen} onOpenChange={setConfirmAllAbsentOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Mark All Absent</DialogTitle>
            <DialogDescription>
              Are you sure you want to mark all eligible{" "}
              {canManageCorrections ? "" : "unmarked "}students in{" "}
              <strong>{selectedBatch?.code}</strong> as <strong>ABSENT</strong>?
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmAllAbsentOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={() => {
                applyBulkStatus("ABSENT");
                setConfirmAllAbsentOpen(false);
              }}
            >
              Mark All Absent
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirm Bulk Save Dialog */}
      <Dialog open={confirmSaveOpen} onOpenChange={setConfirmSaveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Attendance Submission</DialogTitle>
            <DialogDescription>
              Save daily attendance for{" "}
              <strong>
                {selectedBatch?.code} — {selectedBatch?.name}
              </strong>{" "}
              on <strong>{attendanceDateStr}</strong>.
            </DialogDescription>
          </DialogHeader>

          <form action={action} className="space-y-4">
            <input type="hidden" name="batchId" value={selectedBatch?.id ?? ""} />
            <input type="hidden" name="attendanceDate" value={attendanceDateStr} />
            <input
              type="hidden"
              name="entriesJson"
              value={JSON.stringify(changeStats.payloadEntries)}
            />
            <input
              type="hidden"
              name="correctionReason"
              value={correctionReason}
            />

            <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-sm space-y-1.5">
              <p>
                New Marks to Record:{" "}
                <strong className="text-navy-900 tabular-nums">
                  {changeStats.newCount}
                </strong>
              </p>
              <p>
                Existing Records to Correct:{" "}
                <strong className="text-navy-900 tabular-nums">
                  {changeStats.correctedCount}
                </strong>
              </p>
              <p className="text-xs text-slate-600">
                Roster Breakdown: Present {changeStats.summary.present} &bull; Late{" "}
                {changeStats.summary.late} &bull; Absent {changeStats.summary.absent}{" "}
                &bull; On Leave {changeStats.summary.onLeave} (
                {formatAttendancePercentage(
                  changeStats.summary.attendancePercentage
                )}
                )
              </p>
              {needsReason && (
                <p className="text-xs text-slate-700">
                  Correction Reason: <strong>{correctionReason}</strong>
                </p>
              )}
            </div>

            {state.message && !state.ok && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900"
              >
                {state.message}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => setConfirmSaveOpen(false)}
              >
                Back
              </Button>
              <Button type="submit" variant="accent" disabled={isPending}>
                {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Confirm &amp; Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
