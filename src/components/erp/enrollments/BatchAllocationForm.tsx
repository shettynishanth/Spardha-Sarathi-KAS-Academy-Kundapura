"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Layers, Loader2, ShieldCheck } from "lucide-react";
import {
  enrollStudentInBatchAction,
  type Stage4BActionState,
} from "@/app/erp/enrollments/actions";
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

export interface AllocationStudentOption {
  id: string;
  admissionNumber: string;
  fullName: string;
  branchId: string;
  branchCode: string;
  courseId: string | null;
  academicYearId: string | null;
  batchId: string | null;
  currentBatchLabel: string | null;
}

export interface AllocationBatchOption {
  id: string;
  branchId: string;
  courseId: string;
  academicYearId: string;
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
}

interface BatchAllocationFormProps {
  students: AllocationStudentOption[];
  branches: { id: string; code: string; name: string }[];
  academicYears: {
    id: string;
    code: string;
    name: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
  }[];
  courses: { id: string; code: string; title: string; vertical: string }[];
  batches: AllocationBatchOption[];
  defaultStudentId?: string;
  defaultBranchId?: string;
  defaultCourseId?: string;
  defaultAcademicYearId?: string;
  defaultBatchId?: string;
  lockStudent?: boolean;
  onSuccess?: (createdId?: string) => void;
}

const INITIAL_STATE: Stage4BActionState = { ok: false };

export function BatchAllocationForm({
  students,
  branches,
  academicYears,
  courses,
  batches,
  defaultStudentId,
  defaultBranchId,
  defaultCourseId,
  defaultAcademicYearId,
  defaultBatchId,
  lockStudent = false,
  onSuccess,
}: BatchAllocationFormProps) {
  const router = useRouter();
  const [state, action, isPending] = useActionState(
    enrollStudentInBatchAction,
    INITIAL_STATE
  );

  const initialStudent =
    students.find((s) => s.id === defaultStudentId) ?? students[0] ?? null;

  const [studentId, setStudentId] = useState<string>(initialStudent?.id ?? "");
  const [branchId, setBranchId] = useState<string>(
    defaultBranchId ?? initialStudent?.branchId ?? branches[0]?.id ?? ""
  );
  const [academicYearId, setAcademicYearId] = useState<string>(
    defaultAcademicYearId ??
      initialStudent?.academicYearId ??
      academicYears.find((ay) => ay.isCurrent)?.id ??
      academicYears[0]?.id ??
      ""
  );
  const [courseId, setCourseId] = useState<string>(
    defaultCourseId ?? initialStudent?.courseId ?? courses[0]?.id ?? ""
  );
  const [batchId, setBatchId] = useState<string>(defaultBatchId ?? "");
  const [effectiveFrom, setEffectiveFrom] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [notes, setNotes] = useState<string>("");
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === studentId) ?? null,
    [students, studentId]
  );

  const filteredBatches = useMemo(() => {
    return batches.filter((b) => {
      if (branchId && b.branchId !== branchId) return false;
      if (academicYearId && b.academicYearId !== academicYearId) return false;
      if (courseId && b.courseId !== courseId) return false;
      return true;
    });
  }, [batches, branchId, academicYearId, courseId]);

  const selectedBatch = useMemo(
    () => filteredBatches.find((b) => b.id === batchId) ?? null,
    [filteredBatches, batchId]
  );

  const selectedBranch = branches.find((b) => b.id === branchId) ?? null;
  const selectedCourse = courses.find((c) => c.id === courseId) ?? null;
  const selectedAcademicYear =
    academicYears.find((y) => y.id === academicYearId) ?? null;

  useEffect(() => {
    if (batchId && !filteredBatches.some((b) => b.id === batchId)) {
      setBatchId("");
    }
  }, [filteredBatches, batchId]);

  useEffect(() => {
    if (!state.ok) return;
    setConfirmOpen(false);
    if (onSuccess) {
      onSuccess(state.createdId);
      router.refresh();
      return;
    }
    if (state.createdId) {
      router.push(`/erp/enrollments/${state.createdId}`);
    } else {
      router.push("/erp/enrollments");
    }
  }, [state.ok, state.createdId, onSuccess, router]);

  const handleStudentChange = (nextStudentId: string) => {
    setStudentId(nextStudentId);
    const matched = students.find((s) => s.id === nextStudentId);
    if (matched) {
      if (branches.some((b) => b.id === matched.branchId)) {
        setBranchId(matched.branchId);
      }
      if (
        matched.academicYearId &&
        academicYears.some((y) => y.id === matched.academicYearId)
      ) {
        setAcademicYearId(matched.academicYearId);
      }
      if (matched.courseId && courses.some((c) => c.id === matched.courseId)) {
        setCourseId(matched.courseId);
      }
    }
  };

  const availableSeats = selectedBatch
    ? Math.max(0, selectedBatch.maxCapacity - selectedBatch.activeStudentCount)
    : 0;
  const isBatchFull = selectedBatch !== null && availableSeats <= 0;
  const alreadyEnrolledInBatch = Boolean(selectedStudent?.batchId);
  const canOpenConfirm =
    Boolean(selectedStudent) &&
    Boolean(branchId) &&
    Boolean(academicYearId) &&
    Boolean(courseId) &&
    Boolean(selectedBatch) &&
    Boolean(effectiveFrom) &&
    !alreadyEnrolledInBatch &&
    !isBatchFull;

  const missingPrereqs =
    students.length === 0 ||
    branches.length === 0 ||
    academicYears.length === 0 ||
    courses.length === 0 ||
    batches.length === 0;

  return (
    <div className="space-y-6">
      {missingPrereqs && (
        <div
          role="alert"
          className="rounded-md border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900 flex items-start gap-2.5"
        >
          <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            Active students, branches, courses, academic years, and batches must
            exist within your authorized scope before allocating a student to a batch.
          </span>
        </div>
      )}

      {state.message && (
        <div
          role={state.ok ? "status" : "alert"}
          className={
            state.ok
              ? "rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900 flex items-start gap-2.5"
              : "rounded-md border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 flex items-start gap-2.5"
          }
        >
          {state.ok ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
          )}
          <span>{state.message}</span>
        </div>
      )}

      {alreadyEnrolledInBatch && selectedStudent && (
        <div
          role="alert"
          className="rounded-md border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900 flex items-start gap-2.5"
        >
          <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            {selectedStudent.fullName} ({selectedStudent.admissionNumber}) currently
            holds an active enrollment in{" "}
            <strong>{selectedStudent.currentBatchLabel ?? "an active batch"}</strong>.
            Use <strong>Batch Transfer</strong> or <strong>Withdraw</strong> on their
            enrollment or profile page instead of creating a duplicate active enrollment.
          </span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="enroll-student">Student *</Label>
          <select
            id="enroll-student"
            value={studentId}
            disabled={lockStudent}
            onChange={(e) => handleStudentChange(e.target.value)}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 disabled:bg-slate-50"
          >
            <option value="">Select active student...</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName} — {s.admissionNumber} ({s.branchCode})
                {s.batchId ? ` [Enrolled: ${s.currentBatchLabel ?? "Active"}]` : " [Unassigned]"}
              </option>
            ))}
          </select>
          {state.fieldErrors?.studentId?.[0] && (
            <p className="text-xs text-red-600">{state.fieldErrors.studentId[0]}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="enroll-branch">Branch *</Label>
          <select
            id="enroll-branch"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="">Select branch...</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>
          {state.fieldErrors?.branchId?.[0] && (
            <p className="text-xs text-red-600">{state.fieldErrors.branchId[0]}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="enroll-academic-year">Academic Year *</Label>
          <select
            id="enroll-academic-year"
            value={academicYearId}
            onChange={(e) => setAcademicYearId(e.target.value)}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="">Select academic year...</option>
            {academicYears.map((ay) => (
              <option key={ay.id} value={ay.id}>
                {ay.code} — {ay.name}
              </option>
            ))}
          </select>
          {state.fieldErrors?.academicYearId?.[0] && (
            <p className="text-xs text-red-600">{state.fieldErrors.academicYearId[0]}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="enroll-course">Active Course *</Label>
          <select
            id="enroll-course"
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="">Select course...</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title} ({c.vertical})
              </option>
            ))}
          </select>
          {state.fieldErrors?.courseId?.[0] && (
            <p className="text-xs text-red-600">{state.fieldErrors.courseId[0]}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="enroll-effective-from">Effective Enrollment Date *</Label>
          <Input
            id="enroll-effective-from"
            type="date"
            value={effectiveFrom}
            min={selectedAcademicYear?.startDate}
            max={selectedAcademicYear?.endDate}
            onChange={(e) => setEffectiveFrom(e.target.value)}
          />
          {selectedAcademicYear && (
            <p className="text-[11px] text-slate-500">
              Session window: {selectedAcademicYear.startDate} to{" "}
              {selectedAcademicYear.endDate}
            </p>
          )}
          {state.fieldErrors?.effectiveFrom?.[0] && (
            <p className="text-xs text-red-600">{state.fieldErrors.effectiveFrom[0]}</p>
          )}
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="enroll-batch">Eligible Batch Cohort *</Label>
          <select
            id="enroll-batch"
            value={batchId}
            onChange={(e) => setBatchId(e.target.value)}
            className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
          >
            <option value="">
              {filteredBatches.length === 0
                ? "No active batches match selected branch, year, and course"
                : "Select batch cohort..."}
            </option>
            {filteredBatches.map((b) => {
              const avail = Math.max(0, b.maxCapacity - b.activeStudentCount);
              return (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name} ({b.shift} · {b.activeStudentCount}/{b.maxCapacity}{" "}
                  seats · {avail > 0 ? `${avail} open` : "FULL"})
                </option>
              );
            })}
          </select>
          {state.fieldErrors?.batchId?.[0] && (
            <p className="text-xs text-red-600">{state.fieldErrors.batchId[0]}</p>
          )}
        </div>
      </div>

      {/* Live Batch Seat Preview */}
      {selectedBatch && (
        <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-navy-900" />
              <span className="font-semibold text-sm text-navy-900">
                {selectedBatch.code} — {selectedBatch.name}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="navyOutline">{selectedBatch.shift}</Badge>
              <Badge
                variant="neutral"
                className={
                  isBatchFull
                    ? "border-red-200 bg-red-50 text-red-700"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }
              >
                {isBatchFull ? "At Capacity (Full)" : `${availableSeats} Seats Available`}
              </Badge>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-3 text-xs text-slate-600">
            <p>
              Occupied:{" "}
              <strong className="text-navy-900 tabular-nums">
                {selectedBatch.activeStudentCount} / {selectedBatch.maxCapacity}
              </strong>
            </p>
            <p>
              Course: <strong className="text-navy-900">{selectedBatch.courseCode}</strong>
            </p>
            <p>
              Session:{" "}
              <strong className="text-navy-900">{selectedBatch.academicYearCode}</strong>
            </p>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className={`h-full transition-all ${
                isBatchFull ? "bg-red-600" : "bg-emerald-600"
              }`}
              style={{
                width: `${Math.min(
                  100,
                  Math.round(
                    (selectedBatch.activeStudentCount /
                      Math.max(1, selectedBatch.maxCapacity)) *
                      100
                  )
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="enroll-notes">Enrollment Notes (Optional)</Label>
        <textarea
          id="enroll-notes"
          rows={3}
          maxLength={300}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional admission desk remarks, batch allocation notes, or seat override reference..."
          className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-royal-600"
        />
        {state.fieldErrors?.notes?.[0] && (
          <p className="text-xs text-red-600">{state.fieldErrors.notes[0]}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-100">
        <Button
          type="button"
          variant="accent"
          disabled={!canOpenConfirm || isPending}
          onClick={() => setConfirmOpen(true)}
        >
          <ShieldCheck className="h-4 w-4" />
          Review &amp; Confirm Enrollment
        </Button>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Student Batch Enrollment</DialogTitle>
            <DialogDescription>
              Verify the student, academic mapping, effective date, and seat impact before
              recording the enrollment.
            </DialogDescription>
          </DialogHeader>

          {selectedStudent && selectedBatch && (
            <form action={action} className="space-y-4">
              <input type="hidden" name="studentId" value={studentId} />
              <input type="hidden" name="branchId" value={branchId} />
              <input type="hidden" name="academicYearId" value={academicYearId} />
              <input type="hidden" name="courseId" value={courseId} />
              <input type="hidden" name="batchId" value={batchId} />
              <input type="hidden" name="effectiveFrom" value={effectiveFrom} />
              <input type="hidden" name="status" value="ACTIVE" />
              <input type="hidden" name="notes" value={notes} />

              <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-sm space-y-1.5">
                <p>
                  <span className="text-slate-500">Student:</span>{" "}
                  <strong className="text-navy-900">
                    {selectedStudent.fullName} ({selectedStudent.admissionNumber})
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Branch:</span>{" "}
                  <strong className="text-navy-900">
                    {selectedBranch ? `${selectedBranch.code} — ${selectedBranch.name}` : branchId}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Course &amp; Session:</span>{" "}
                  <strong className="text-navy-900">
                    {selectedCourse ? `${selectedCourse.code} — ${selectedCourse.title}` : courseId}{" "}
                    ({selectedAcademicYear?.code})
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Batch Allocation:</span>{" "}
                  <strong className="text-navy-900">
                    {selectedBatch.code} — {selectedBatch.name} ({selectedBatch.shift})
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Seat Impact:</span>{" "}
                  <strong className="text-navy-900 tabular-nums">
                    {selectedBatch.activeStudentCount} &rarr;{" "}
                    {selectedBatch.activeStudentCount + 1} / {selectedBatch.maxCapacity}
                  </strong>
                </p>
                <p>
                  <span className="text-slate-500">Effective Date:</span>{" "}
                  <strong className="text-navy-900 tabular-nums">{effectiveFrom}</strong>
                </p>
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
                  onClick={() => setConfirmOpen(false)}
                >
                  Back
                </Button>
                <Button type="submit" variant="accent" disabled={isPending}>
                  {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirm Enrollment
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
