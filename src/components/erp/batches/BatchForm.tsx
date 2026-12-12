"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import {
  createBatchAction,
  updateBatchAction,
} from "@/app/erp/batches/actions";
import type { Stage4AActionState } from "@/app/erp/courses/actions";
import { BATCH_SHIFTS } from "@/lib/validations/stage4a";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface BatchFormProps {
  mode: "create" | "edit";
  branches: { id: string; code: string; name: string }[];
  courses: { id: string; code: string; title: string; vertical: string }[];
  academicYears: {
    id: string;
    code: string;
    name: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
  }[];
  defaultCourseId?: string;
  initialData?: {
    batchId: string;
    code: string;
    name: string;
    branchId: string;
    courseId: string;
    academicYearId: string;
    shift: string;
    maxCapacity: number;
    isActive: boolean;
  };
}

const INITIAL_STATE: Stage4AActionState = { ok: false };

export function BatchForm({
  mode,
  branches,
  courses,
  academicYears,
  defaultCourseId,
  initialData,
}: BatchFormProps) {
  const router = useRouter();
  const actionFn = mode === "create" ? createBatchAction : updateBatchAction;
  const [state, action, isPending] = useActionState(actionFn, INITIAL_STATE);

  useEffect(() => {
    if (!state.ok) return;
    if (mode === "create" && state.createdId) {
      router.push(`/erp/batches/${state.createdId}`);
    } else if (mode === "edit") {
      router.refresh();
    }
  }, [state.ok, state.createdId, mode, router]);

  const missingPrereqs =
    branches.length === 0 || courses.length === 0 || academicYears.length === 0;

  const defaultYearId =
    initialData?.academicYearId ??
    academicYears.find((y) => y.isCurrent)?.id ??
    academicYears[0]?.id ??
    "";

  return (
    <form action={action} className="space-y-6">
      {missingPrereqs && (
        <div
          role="alert"
          className="rounded-md border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900 flex items-start gap-2.5"
        >
          <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            Ensure at least one active Branch, active Course, and active Academic Year exist before creating a batch.
          </span>
        </div>
      )}

      {mode === "edit" && initialData && (
        <input type="hidden" name="batchId" value={initialData.batchId} />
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
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="batch-code">Batch Code *</Label>
            <Input
              id="batch-code"
              name="code"
              defaultValue={initialData?.code ?? ""}
              placeholder="e.g. BLR-MAIN-UPSC-M2"
              required
              aria-invalid={Boolean(state.fieldErrors?.code)}
              aria-describedby={state.fieldErrors?.code ? "batch-code-err" : undefined}
            />
            {state.fieldErrors?.code?.[0] && (
              <p id="batch-code-err" className="text-xs text-red-600">
                {state.fieldErrors.code[0]}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="batch-name">Batch Name *</Label>
            <Input
              id="batch-name"
              name="name"
              defaultValue={initialData?.name ?? ""}
              placeholder="e.g. Bengaluru UPSC Morning Batch 02"
              required
              aria-invalid={Boolean(state.fieldErrors?.name)}
              aria-describedby={state.fieldErrors?.name ? "batch-name-err" : undefined}
            />
            {state.fieldErrors?.name?.[0] && (
              <p id="batch-name-err" className="text-xs text-red-600">
                {state.fieldErrors.name[0]}
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="batch-branch">Branch *</Label>
            <select
              id="batch-branch"
              name="branchId"
              defaultValue={initialData?.branchId ?? branches[0]?.id ?? ""}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
              required
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="batch-course">Course *</Label>
            <select
              id="batch-course"
              name="courseId"
              defaultValue={
                initialData?.courseId ?? defaultCourseId ?? courses[0]?.id ?? ""
              }
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
              required
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="batch-year">Academic Year &amp; Schedule Window *</Label>
            <select
              id="batch-year"
              name="academicYearId"
              defaultValue={defaultYearId}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
              required
            >
              {academicYears.map((ay) => (
                <option key={ay.id} value={ay.id}>
                  {ay.code} ({ay.startDate} to {ay.endDate})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="batch-shift">Schedule Shift *</Label>
            <select
              id="batch-shift"
              name="shift"
              defaultValue={initialData?.shift ?? "MORNING"}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              {BATCH_SHIFTS.map((shift) => (
                <option key={shift} value={shift}>
                  {shift}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="batch-capacity">Seat Capacity (1–500) *</Label>
            <Input
              id="batch-capacity"
              name="maxCapacity"
              type="number"
              min={1}
              max={500}
              defaultValue={initialData?.maxCapacity ?? 60}
              required
              aria-invalid={Boolean(state.fieldErrors?.maxCapacity)}
              aria-describedby={
                state.fieldErrors?.maxCapacity ? "batch-capacity-err" : undefined
              }
            />
            {state.fieldErrors?.maxCapacity?.[0] && (
              <p id="batch-capacity-err" className="text-xs text-red-600">
                {state.fieldErrors.maxCapacity[0]}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="batch-status">Status *</Label>
            <select
              id="batch-status"
              name="isActive"
              defaultValue={initialData?.isActive === false ? "false" : "true"}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="true">Active (Open for Enrollments)</option>
              <option value="false">Archived / Inactive</option>
            </select>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-3">
        <Button type="submit" variant="accent" disabled={isPending || missingPrereqs}>
          {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          {mode === "create" ? "Create Batch" : "Save Batch Changes"}
        </Button>
      </div>
    </form>
  );
}
