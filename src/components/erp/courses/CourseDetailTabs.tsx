"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Archive, CheckCircle2, Layers, RotateCcw } from "lucide-react";
import {
  toggleCourseArchiveAction,
  type Stage4AActionState,
} from "@/app/erp/courses/actions";
import { CourseForm } from "@/components/erp/courses/CourseForm";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface CourseDetailViewData {
  id: string;
  code: string;
  title: string;
  vertical: string;
  durationMonths: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  activeEnrollmentCount: number;
  batches: {
    id: string;
    code: string;
    name: string;
    shift: string;
    maxCapacity: number;
    isActive: boolean;
    activeStudents: number;
    branch: { id: string; code: string; name: string };
    academicYear: { id: string; code: string; name: string };
  }[];
  auditLogs: {
    id: string;
    action: string;
    actorEmail: string | null;
    createdAt: string;
  }[];
}

interface CourseDetailTabsProps {
  course: CourseDetailViewData;
  canManage: boolean;
  canViewBatches: boolean;
  canManageBatches: boolean;
}

export function CourseDetailTabs({
  course,
  canManage,
  canViewBatches,
  canManageBatches,
}: CourseDetailTabsProps) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<Stage4AActionState | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  const distinctBranches = Array.from(
    new Map(course.batches.map((b) => [b.branch.id, b.branch])).values()
  );

  const handleToggleArchive = () => {
    const nextActive = !course.isActive;
    startTransition(async () => {
      const res = await toggleCourseArchiveAction(course.id, nextActive);
      setStatusFeedback(res);
      setConfirmOpen(false);
      if (res.ok) {
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold text-navy-900">
              {course.title}
            </h1>
            <Badge variant={course.isActive ? "royal" : "neutral"}>
              {course.isActive ? "ACTIVE" : "ARCHIVED"}
            </Badge>
            <Badge variant="gold">{course.vertical}</Badge>
          </div>
          <p className="text-sm text-slate-600 tabular-nums">
            Code: <strong className="text-navy-900">{course.code}</strong> •
            Duration: <strong>{course.durationMonths} months</strong> • Scoped
            Active Students: <strong>{course.activeEnrollmentCount}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageBatches && course.isActive && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/erp/batches/new?courseId=${course.id}`}>
                <Layers className="h-4 w-4" />
                Add Batch
              </Link>
            </Button>
          )}
          {canManage && (
            <Button
              type="button"
              variant={course.isActive ? "outline" : "accent"}
              size="sm"
              disabled={isPending}
              onClick={() => setConfirmOpen(true)}
            >
              {course.isActive ? (
                <>
                  <Archive className="h-4 w-4" />
                  Archive Course
                </>
              ) : (
                <>
                  <RotateCcw className="h-4 w-4" />
                  Reactivate Course
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {statusFeedback?.message && (
        <div
          role={statusFeedback.ok ? "status" : "alert"}
          className={
            statusFeedback.ok
              ? "rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900 flex items-start gap-2.5"
              : "rounded-md border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 flex items-start gap-2.5"
          }
        >
          {statusFeedback.ok ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{statusFeedback.message}</span>
        </div>
      )}

      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="flex flex-wrap h-auto justify-start gap-1 bg-slate-100 p-1.5">
          <TabsTrigger value="overview">
            Overview &amp; Batches ({course.batches.length})
          </TabsTrigger>
          {canManage && <TabsTrigger value="edit">Edit Course</TabsTrigger>}
          <TabsTrigger value="activity">Activity History</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Authorized Batches
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-navy-900 tabular-nums">
                {course.batches.length}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {course.batches.filter((b) => b.isActive).length} currently active
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Active Enrollments
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-navy-900 tabular-nums">
                {course.activeEnrollmentCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Within your branch scope
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Running Branches
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-navy-900 tabular-nums">
                {distinctBranches.length}
              </div>
              <div className="mt-1 text-xs text-slate-500 truncate">
                {distinctBranches.length > 0
                  ? distinctBranches.map((b) => b.code).join(", ")
                  : "No batches linked yet"}
              </div>
            </div>
          </div>

          <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
            <div className="border-b border-slate-200 px-5 py-3.5 flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-navy-900">
                Associated Batches
              </h2>
            </div>

            {course.batches.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No batches found for this course within your branch scope.
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Batch</th>
                    <th className="px-4 py-3">Branch</th>
                    <th className="px-4 py-3">Academic Year</th>
                    <th className="px-4 py-3">Shift</th>
                    <th className="px-4 py-3">Enrollment</th>
                    <th className="px-4 py-3">Status</th>
                    {canViewBatches && <th className="px-4 py-3 text-right">View</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {course.batches.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-navy-900">{b.name}</div>
                        <div className="text-xs text-slate-500 tabular-nums">{b.code}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {b.branch.code} — {b.branch.name}
                      </td>
                      <td className="px-4 py-3 text-slate-700 tabular-nums">
                        {b.academicYear.code}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{b.shift}</td>
                      <td className="px-4 py-3 tabular-nums text-navy-900 font-medium">
                        {b.activeStudents} / {b.maxCapacity}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={b.isActive ? "royal" : "neutral"}>
                          {b.isActive ? "ACTIVE" : "ARCHIVED"}
                        </Badge>
                      </td>
                      {canViewBatches && (
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/erp/batches/${b.id}`}
                            className="text-xs font-semibold text-royal-600 hover:text-navy-900"
                          >
                            Open →
                          </Link>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </TabsContent>

        {canManage && (
          <TabsContent value="edit">
            <CourseForm
              mode="edit"
              initialData={{
                courseId: course.id,
                code: course.code,
                title: course.title,
                vertical: course.vertical,
                durationMonths: course.durationMonths,
                isActive: course.isActive,
              }}
            />
          </TabsContent>
        )}

        <TabsContent value="activity">
          <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-3">
            <h2 className="font-display text-base font-bold text-navy-900">
              Course Audit History
            </h2>
            {course.auditLogs.length === 0 ? (
              <p className="text-sm text-slate-500">
                No audit entries recorded or visible for your role.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {course.auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-semibold text-navy-900">{log.action}</span>
                      <span className="text-slate-500">
                        {" "}
                        by {log.actorEmail ?? "System"}
                      </span>
                    </div>
                    <span className="text-slate-400 tabular-nums">
                      {log.createdAt.slice(0, 19).replace("T", " ")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {course.isActive ? "Archive Course?" : "Reactivate Course?"}
            </DialogTitle>
            <DialogDescription>
              {course.isActive
                ? `Archiving '${course.code}' removes it from new batch and admission forms. Courses with active batches or enrolled students cannot be archived.`
                : `Reactivating '${course.code}' allows creating new batches and linking admissions to this course again.`}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmOpen(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={handleToggleArchive}
              disabled={isPending}
            >
              {course.isActive ? "Confirm Archive" : "Confirm Reactivate"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
