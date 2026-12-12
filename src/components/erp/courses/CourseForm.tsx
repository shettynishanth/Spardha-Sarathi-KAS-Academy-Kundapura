"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import {
  createCourseAction,
  updateCourseAction,
  type Stage4AActionState,
} from "@/app/erp/courses/actions";
import { COURSE_VERTICALS, type CourseVerticalType } from "@/lib/validations/stage4a";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface CourseFormProps {
  mode: "create" | "edit";
  initialData?: {
    courseId: string;
    code: string;
    title: string;
    vertical: string;
    durationMonths: number;
    isActive: boolean;
  };
}

const INITIAL_STATE: Stage4AActionState = { ok: false };

export function CourseForm({ mode, initialData }: CourseFormProps) {
  const router = useRouter();
  const actionFn = mode === "create" ? createCourseAction : updateCourseAction;
  const [state, action, isPending] = useActionState(actionFn, INITIAL_STATE);

  useEffect(() => {
    if (!state.ok) return;
    if (mode === "create" && state.createdId) {
      router.push(`/erp/courses/${state.createdId}`);
    } else if (mode === "edit") {
      router.refresh();
    }
  }, [state.ok, state.createdId, mode, router]);

  const defaultVertical = COURSE_VERTICALS.includes(
    (initialData?.vertical ?? "") as CourseVerticalType
  )
    ? initialData!.vertical
    : COURSE_VERTICALS[0];

  return (
    <form action={action} className="space-y-6">
      {mode === "edit" && initialData && (
        <input type="hidden" name="courseId" value={initialData.courseId} />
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
            <Label htmlFor="course-code">Course Code *</Label>
            <Input
              id="course-code"
              name="code"
              defaultValue={initialData?.code ?? ""}
              placeholder="e.g. UPSC-GS-2027"
              required
              aria-invalid={Boolean(state.fieldErrors?.code)}
              aria-describedby={state.fieldErrors?.code ? "course-code-err" : undefined}
            />
            {state.fieldErrors?.code?.[0] && (
              <p id="course-code-err" className="text-xs text-red-600">
                {state.fieldErrors.code[0]}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="course-vertical">Exam Vertical / Course Type *</Label>
            <select
              id="course-vertical"
              name="vertical"
              defaultValue={defaultVertical}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
              aria-invalid={Boolean(state.fieldErrors?.vertical)}
              aria-describedby={
                state.fieldErrors?.vertical ? "course-vertical-err" : undefined
              }
            >
              {COURSE_VERTICALS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
            {state.fieldErrors?.vertical?.[0] && (
              <p id="course-vertical-err" className="text-xs text-red-600">
                {state.fieldErrors.vertical[0]}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="course-title">Course Title *</Label>
          <Input
            id="course-title"
            name="title"
            defaultValue={initialData?.title ?? ""}
            placeholder="e.g. UPSC CSE GS Prelims-cum-Mains Integrated"
            required
            aria-invalid={Boolean(state.fieldErrors?.title)}
            aria-describedby={state.fieldErrors?.title ? "course-title-err" : undefined}
          />
          {state.fieldErrors?.title?.[0] && (
            <p id="course-title-err" className="text-xs text-red-600">
              {state.fieldErrors.title[0]}
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="course-duration">Duration (Months) *</Label>
            <Input
              id="course-duration"
              name="durationMonths"
              type="number"
              min={1}
              max={48}
              defaultValue={initialData?.durationMonths ?? 12}
              required
              aria-invalid={Boolean(state.fieldErrors?.durationMonths)}
              aria-describedby={
                state.fieldErrors?.durationMonths ? "course-duration-err" : undefined
              }
            />
            {state.fieldErrors?.durationMonths?.[0] && (
              <p id="course-duration-err" className="text-xs text-red-600">
                {state.fieldErrors.durationMonths[0]}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="course-status">Status *</Label>
            <select
              id="course-status"
              name="isActive"
              defaultValue={initialData?.isActive === false ? "false" : "true"}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="true">Active (Open for Batches &amp; Admissions)</option>
              <option value="false">Archived / Inactive</option>
            </select>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-3">
        <Button type="submit" variant="accent" disabled={isPending}>
          {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          {mode === "create" ? "Create Course" : "Save Course Changes"}
        </Button>
      </div>
    </form>
  );
}
