"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Info, Loader2, Lock } from "lucide-react";
import {
  createExaminationAction,
  updateExaminationAction,
  type Stage4DActionState,
} from "@/app/erp/exams/actions";
import {
  EXAM_TYPES,
  EXAM_TYPE_LABELS,
  type ExamTypeValue,
} from "@/lib/validations/stage4d";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface ExamFormBranchOption {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

export interface ExamFormAcademicYearOption {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  isActive: boolean;
}

export interface ExamFormCourseOption {
  id: string;
  code: string;
  title: string;
  vertical: string;
  isActive: boolean;
}

export interface ExamFormBatchOption {
  id: string;
  code: string;
  name: string;
  branchId: string;
  academicYearId: string;
  courseId: string;
  isActive: boolean;
}

interface ExaminationFormProps {
  mode: "create" | "edit";
  branches: ExamFormBranchOption[];
  academicYears: ExamFormAcademicYearOption[];
  courses: ExamFormCourseOption[];
  batches: ExamFormBatchOption[];
  hierarchyLocked?: boolean;
  editLocked?: boolean;
  editLockReason?: string;
  initialData?: {
    examinationId: string;
    code: string;
    name: string;
    examType: ExamTypeValue;
    description: string;
    branchId: string;
    academicYearId: string;
    courseId: string;
    batchId: string;
    startDate: string;
    endDate: string;
    registrationDeadline: string;
    isActive: boolean;
  };
}

const INITIAL_STATE: Stage4DActionState = { ok: false };

export function ExaminationForm({
  mode,
  branches,
  academicYears,
  courses,
  batches,
  hierarchyLocked = false,
  editLocked = false,
  editLockReason,
  initialData,
}: ExaminationFormProps) {
  const router = useRouter();
  const actionFn =
    mode === "create" ? createExaminationAction : updateExaminationAction;
  const [state, action, isPending] = useActionState(actionFn, INITIAL_STATE);

  const defaultBranchId = initialData?.branchId ?? branches[0]?.id ?? "";
  const defaultYearId =
    initialData?.academicYearId ??
    academicYears.find((y) => y.isCurrent)?.id ??
    academicYears[0]?.id ??
    "";
  const defaultCourseId = initialData?.courseId ?? courses[0]?.id ?? "";

  const [branchId, setBranchId] = useState(defaultBranchId);
  const [academicYearId, setAcademicYearId] = useState(defaultYearId);
  const [courseId, setCourseId] = useState(defaultCourseId);
  const [batchId, setBatchId] = useState(initialData?.batchId ?? "");

  const eligibleBatches = useMemo(() => {
    return batches.filter(
      (b) =>
        b.branchId === branchId &&
        b.academicYearId === academicYearId &&
        b.courseId === courseId
    );
  }, [batches, branchId, academicYearId, courseId]);

  useEffect(() => {
    if (!batchId) return;
    const stillValid = eligibleBatches.some((b) => b.id === batchId);
    if (!stillValid) {
      setBatchId("");
    }
  }, [eligibleBatches, batchId]);

  useEffect(() => {
    if (!state.ok) return;
    if (mode === "create" && state.createdId) {
      router.push(`/erp/exams/${state.createdId}`);
    } else if (mode === "edit") {
      router.refresh();
    }
  }, [state.ok, state.createdId, mode, router]);

  const missingPrereqs =
    branches.length === 0 || academicYears.length === 0 || courses.length === 0;

  return (
    <form action={action} className="space-y-6">
      {missingPrereqs && (
        <div
          role="alert"
          className="rounded-md border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900 flex items-start gap-2.5"
        >
          <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            Ensure at least one active Branch, Academic Year, and Course exist in your
            institute scope before creating an examination.
          </span>
        </div>
      )}

      {editLocked && (
        <div
          role="status"
          className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-start gap-2.5"
        >
          <Lock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Examination Definition Locked</p>
            <p className="mt-0.5 text-xs text-amber-800">
              {editLockReason ??
                "This examination's workflow state prevents editing definition fields. Only activation status toggling is allowed."}
            </p>
          </div>
        </div>
      )}

      {!editLocked && hierarchyLocked && (
        <div
          role="status"
          className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 flex items-start gap-2.5"
        >
          <Info className="h-4 w-4 text-royal-600 shrink-0 mt-0.5" />
          <span>
            Branch, Academic Year, Course, and Batch are locked because subjects or
            student registrations already exist for this examination.
          </span>
        </div>
      )}

      {mode === "edit" && initialData && (
        <input
          type="hidden"
          name="examinationId"
          value={initialData.examinationId}
        />
      )}

      {(editLocked || hierarchyLocked) && (
        <>
          <input type="hidden" name="branchId" value={branchId} />
          <input type="hidden" name="academicYearId" value={academicYearId} />
          <input type="hidden" name="courseId" value={courseId} />
          <input type="hidden" name="batchId" value={batchId} />
        </>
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
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{state.message}</span>
        </div>
      )}

      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="exam-code">Examination Code *</Label>
            <Input
              id="exam-code"
              name="code"
              defaultValue={initialData?.code ?? ""}
              placeholder="e.g. UPSC-GS-MOCK-01"
              required
              disabled={editLocked}
              aria-invalid={Boolean(state.fieldErrors?.code)}
              aria-describedby={state.fieldErrors?.code ? "exam-code-err" : undefined}
            />
            {state.fieldErrors?.code?.[0] && (
              <p id="exam-code-err" className="text-xs text-red-600">
                {state.fieldErrors.code[0]}
              </p>
            )}
          </div>

          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor="exam-name">Examination Name *</Label>
            <Input
              id="exam-name"
              name="name"
              defaultValue={initialData?.name ?? ""}
              placeholder="e.g. UPSC Prelims GS Paper I — All-India Mock Test 01"
              required
              disabled={editLocked}
              aria-invalid={Boolean(state.fieldErrors?.name)}
              aria-describedby={state.fieldErrors?.name ? "exam-name-err" : undefined}
            />
            {state.fieldErrors?.name?.[0] && (
              <p id="exam-name-err" className="text-xs text-red-600">
                {state.fieldErrors.name[0]}
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="exam-type">Examination Type *</Label>
            <select
              id="exam-type"
              name="examType"
              defaultValue={initialData?.examType ?? "MOCK_TEST"}
              disabled={editLocked}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 disabled:bg-slate-100"
              aria-invalid={Boolean(state.fieldErrors?.examType)}
              aria-describedby={
                state.fieldErrors?.examType ? "exam-type-err" : undefined
              }
            >
              {EXAM_TYPES.map((t) => (
                <option key={t} value={t}>
                  {EXAM_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            {state.fieldErrors?.examType?.[0] && (
              <p id="exam-type-err" className="text-xs text-red-600">
                {state.fieldErrors.examType[0]}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exam-active">Active Status *</Label>
            <select
              id="exam-active"
              name="isActive"
              defaultValue={initialData?.isActive === false ? "false" : "true"}
              disabled={editLocked}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 disabled:bg-slate-100"
            >
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="exam-branch">Branch *</Label>
            <select
              id="exam-branch"
              name={hierarchyLocked || editLocked ? undefined : "branchId"}
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              disabled={hierarchyLocked || editLocked}
              required
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 disabled:bg-slate-100"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                  {!b.isActive ? " (Inactive)" : ""}
                </option>
              ))}
            </select>
            {state.fieldErrors?.branchId?.[0] && (
              <p className="text-xs text-red-600">{state.fieldErrors.branchId[0]}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exam-year">Academic Year *</Label>
            <select
              id="exam-year"
              name={hierarchyLocked || editLocked ? undefined : "academicYearId"}
              value={academicYearId}
              onChange={(e) => setAcademicYearId(e.target.value)}
              disabled={hierarchyLocked || editLocked}
              required
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 disabled:bg-slate-100"
            >
              {academicYears.map((ay) => (
                <option key={ay.id} value={ay.id}>
                  {ay.code} ({ay.startDate} to {ay.endDate})
                  {!ay.isActive ? " (Inactive)" : ""}
                </option>
              ))}
            </select>
            {state.fieldErrors?.academicYearId?.[0] && (
              <p className="text-xs text-red-600">
                {state.fieldErrors.academicYearId[0]}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exam-course">Course *</Label>
            <select
              id="exam-course"
              name={hierarchyLocked || editLocked ? undefined : "courseId"}
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              disabled={hierarchyLocked || editLocked}
              required
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 disabled:bg-slate-100"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                  {!c.isActive ? " (Archived)" : ""}
                </option>
              ))}
            </select>
            {state.fieldErrors?.courseId?.[0] && (
              <p className="text-xs text-red-600">{state.fieldErrors.courseId[0]}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exam-batch">Optional Batch</Label>
            <select
              id="exam-batch"
              name={hierarchyLocked || editLocked ? undefined : "batchId"}
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              disabled={hierarchyLocked || editLocked}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900 disabled:bg-slate-100"
            >
              <option value="">All Batches (Course-Wide)</option>
              {eligibleBatches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                  {!b.isActive ? " (Archived)" : ""}
                </option>
              ))}
            </select>
            {state.fieldErrors?.batchId?.[0] && (
              <p className="text-xs text-red-600">{state.fieldErrors.batchId[0]}</p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="exam-start-date">Start Date *</Label>
            <Input
              id="exam-start-date"
              name="startDate"
              type="date"
              defaultValue={initialData?.startDate ?? ""}
              required
              disabled={editLocked}
              aria-invalid={Boolean(state.fieldErrors?.startDate)}
              aria-describedby={
                state.fieldErrors?.startDate ? "exam-start-err" : undefined
              }
            />
            {state.fieldErrors?.startDate?.[0] && (
              <p id="exam-start-err" className="text-xs text-red-600">
                {state.fieldErrors.startDate[0]}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exam-end-date">End Date *</Label>
            <Input
              id="exam-end-date"
              name="endDate"
              type="date"
              defaultValue={initialData?.endDate ?? ""}
              required
              disabled={editLocked}
              aria-invalid={Boolean(state.fieldErrors?.endDate)}
              aria-describedby={
                state.fieldErrors?.endDate ? "exam-end-err" : undefined
              }
            />
            {state.fieldErrors?.endDate?.[0] && (
              <p id="exam-end-err" className="text-xs text-red-600">
                {state.fieldErrors.endDate[0]}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exam-reg-deadline">Registration Deadline</Label>
            <Input
              id="exam-reg-deadline"
              name="registrationDeadline"
              type="date"
              defaultValue={initialData?.registrationDeadline ?? ""}
              disabled={editLocked}
              aria-invalid={Boolean(state.fieldErrors?.registrationDeadline)}
              aria-describedby={
                state.fieldErrors?.registrationDeadline
                  ? "exam-reg-deadline-err"
                  : undefined
              }
            />
            {state.fieldErrors?.registrationDeadline?.[0] && (
              <p id="exam-reg-deadline-err" className="text-xs text-red-600">
                {state.fieldErrors.registrationDeadline[0]}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="exam-description">Description &amp; Notes</Label>
          <textarea
            id="exam-description"
            name="description"
            rows={3}
            defaultValue={initialData?.description ?? ""}
            disabled={editLocked}
            placeholder="Syllabus coverage, exam guidelines, or administrative notes..."
            className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-royal-600 disabled:bg-slate-100"
          />
          {state.fieldErrors?.description?.[0] && (
            <p className="text-xs text-red-600">
              {state.fieldErrors.description[0]}
            </p>
          )}
        </div>
      </div>

      {!editLocked && (
        <div className="flex flex-wrap justify-end gap-3">
          <Button
            type="submit"
            variant="accent"
            disabled={isPending || missingPrereqs}
          >
            {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "create" ? "Create Examination" : "Save Examination Changes"}
          </Button>
        </div>
      )}
    </form>
  );
}
