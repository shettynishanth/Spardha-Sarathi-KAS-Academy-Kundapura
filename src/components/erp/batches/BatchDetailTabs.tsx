"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Archive, CheckCircle2, RotateCcw } from "lucide-react";
import { toggleBatchArchiveAction } from "@/app/erp/batches/actions";
import type { Stage4AActionState } from "@/app/erp/courses/actions";
import type { StudentProfileAccessMode } from "@/lib/services/student-scope";
import { BatchForm } from "@/components/erp/batches/BatchForm";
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

export interface BatchDetailViewData {
  id: string;
  code: string;
  name: string;
  shift: string;
  maxCapacity: number;
  isActive: boolean;
  activeStudentCount: number;
  branch: { id: string; code: string; name: string; city: string; isActive: boolean };
  course: {
    id: string;
    code: string;
    title: string;
    vertical: string;
    durationMonths: number;
    isActive: boolean;
  };
  academicYear: {
    id: string;
    code: string;
    name: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
    isActive: boolean;
  };
  facultyAssignments: {
    id: string;
    facultyId: string;
    fullName: string;
    employeeCode: string;
    specialization: string | null;
    subject: string | null;
    status: string;
  }[];
  enrolledStudents: {
    id: string;
    admissionNumber: string;
    fullName: string;
    email?: string;
    phone?: string;
    academicStatus: string;
    admissionDate: string;
  }[];
  auditLogs: {
    id: string;
    action: string;
    actorEmail: string | null;
    createdAt: string;
  }[];
}

interface BatchDetailTabsProps {
  batch: BatchDetailViewData;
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
  canManage: boolean;
  canViewCourses: boolean;
  canViewFaculty: boolean;
  canViewRoster: boolean;
  studentAccessMode: StudentProfileAccessMode;
}

export function BatchDetailTabs({
  batch,
  branches,
  courses,
  academicYears,
  canManage,
  canViewCourses,
  canViewFaculty,
  canViewRoster,
  studentAccessMode,
}: BatchDetailTabsProps) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [feedback, setFeedback] = useState<Stage4AActionState | null>(null);
  const [isPending, startTransition] = useTransition();

  const utilizationPct = Math.min(
    100,
    Math.round((batch.activeStudentCount / Math.max(1, batch.maxCapacity)) * 100)
  );

  const handleToggleArchive = () => {
    const nextActive = !batch.isActive;
    startTransition(async () => {
      const res = await toggleBatchArchiveAction(batch.id, nextActive);
      setFeedback(res);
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
              {batch.name}
            </h1>
            <Badge variant={batch.isActive ? "royal" : "neutral"}>
              {batch.isActive ? "ACTIVE" : "ARCHIVED"}
            </Badge>
            <Badge variant="gold">{batch.shift}</Badge>
          </div>
          <p className="text-sm text-slate-600 tabular-nums">
            Code: <strong className="text-navy-900">{batch.code}</strong> •{" "}
            {batch.branch.code} — {batch.branch.name} • Session{" "}
            <strong>{batch.academicYear.code}</strong> ({batch.academicYear.startDate}{" "}
            to {batch.academicYear.endDate})
          </p>
        </div>

        {canManage && (
          <Button
            type="button"
            variant={batch.isActive ? "outline" : "accent"}
            size="sm"
            disabled={isPending}
            onClick={() => setConfirmOpen(true)}
          >
            {batch.isActive ? (
              <>
                <Archive className="h-4 w-4" />
                Archive Batch
              </>
            ) : (
              <>
                <RotateCcw className="h-4 w-4" />
                Reactivate Batch
              </>
            )}
          </Button>
        )}
      </div>

      {feedback?.message && (
        <div
          role={feedback.ok ? "status" : "alert"}
          className={
            feedback.ok
              ? "rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900 flex items-start gap-2.5"
              : "rounded-md border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 flex items-start gap-2.5"
          }
        >
          {feedback.ok ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="flex flex-wrap h-auto justify-start gap-1 bg-slate-100 p-1.5">
          <TabsTrigger value="overview">Overview &amp; Enrollment</TabsTrigger>
          <TabsTrigger value="faculty">
            Faculty ({batch.facultyAssignments.length})
          </TabsTrigger>
          {canManage && <TabsTrigger value="edit">Edit Batch</TabsTrigger>}
          <TabsTrigger value="activity">Activity History</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Linked Course
              </div>
              <div className="mt-2 font-display text-base font-bold text-navy-900">
                {canViewCourses ? (
                  <Link
                    href={`/erp/courses/${batch.course.id}`}
                    className="hover:text-royal-600"
                  >
                    {batch.course.title}
                  </Link>
                ) : (
                  batch.course.title
                )}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {batch.course.code} • {batch.course.vertical} (
                {batch.course.durationMonths} mos)
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Seat Utilization
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-navy-900 tabular-nums">
                {batch.activeStudentCount} / {batch.maxCapacity}
              </div>
              <div className="mt-2 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-royal-600"
                  style={{ width: `${utilizationPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Session Schedule
              </div>
              <div className="mt-2 font-display text-base font-bold text-navy-900 tabular-nums">
                {batch.academicYear.name}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                {batch.academicYear.startDate} to {batch.academicYear.endDate} •{" "}
                {batch.shift}
              </div>
            </div>
          </div>

          {canViewRoster && (
            <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
              <div className="border-b border-slate-200 px-5 py-3.5 flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-navy-900">
                  Enrolled Students ({batch.enrolledStudents.length})
                </h2>
              </div>

              {batch.enrolledStudents.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No students are currently assigned to this batch.
                </div>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Admission No</th>
                      {studentAccessMode === "FULL" && (
                        <th className="px-4 py-3">Contact</th>
                      )}
                      <th className="px-4 py-3">Admission Date</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Profile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {batch.enrolledStudents.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-navy-900">
                          {s.fullName}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-navy-900">
                          {s.admissionNumber}
                        </td>
                        {studentAccessMode === "FULL" && (
                          <td className="px-4 py-3 text-xs text-slate-600">
                            <div>{s.phone ?? "—"}</div>
                            <div className="text-slate-400">{s.email ?? ""}</div>
                          </td>
                        )}
                        <td className="px-4 py-3 tabular-nums text-slate-600">
                          {s.admissionDate}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              s.academicStatus === "ACTIVE" ? "royal" : "neutral"
                            }
                          >
                            {s.academicStatus}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/erp/students/${s.id}`}
                            className="text-xs font-semibold text-royal-600 hover:text-navy-900"
                          >
                            View →
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </TabsContent>

        <TabsContent value="faculty">
          <div className="rounded-md border border-slate-200 bg-white shadow-sm overflow-x-auto">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h2 className="font-display text-base font-bold text-navy-900">
                Assigned Faculty
              </h2>
            </div>

            {batch.facultyAssignments.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No faculty members have been assigned to this batch yet. Assign
                batches from a Faculty member&apos;s profile page.
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Faculty</th>
                    <th className="px-4 py-3">Employee Code</th>
                    <th className="px-4 py-3">Subject</th>
                    <th className="px-4 py-3">Status</th>
                    {canViewFaculty && (
                      <th className="px-4 py-3 text-right">Profile</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {batch.facultyAssignments.map((fa) => (
                    <tr key={fa.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-navy-900">
                          {fa.fullName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {fa.specialization || "Not specified"}
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-navy-900">
                        {fa.employeeCode}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {fa.subject ?? "General"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="navyOutline">{fa.status}</Badge>
                      </td>
                      {canViewFaculty && (
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/erp/faculty/${fa.facultyId}`}
                            className="text-xs font-semibold text-royal-600 hover:text-navy-900"
                          >
                            View →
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
            <BatchForm
              mode="edit"
              branches={branches}
              courses={courses}
              academicYears={academicYears}
              initialData={{
                batchId: batch.id,
                code: batch.code,
                name: batch.name,
                branchId: batch.branch.id,
                courseId: batch.course.id,
                academicYearId: batch.academicYear.id,
                shift: batch.shift,
                maxCapacity: batch.maxCapacity,
                isActive: batch.isActive,
              }}
            />
          </TabsContent>
        )}

        <TabsContent value="activity">
          <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-3">
            <h2 className="font-display text-base font-bold text-navy-900">
              Batch Audit History
            </h2>
            {batch.auditLogs.length === 0 ? (
              <p className="text-sm text-slate-500">
                No audit entries recorded or visible for your role.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {batch.auditLogs.map((log) => (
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
              {batch.isActive ? "Archive Batch?" : "Reactivate Batch?"}
            </DialogTitle>
            <DialogDescription>
              {batch.isActive
                ? `Archiving '${batch.code}' removes it from new student admissions. Batches with active enrolled students cannot be archived.`
                : `Reactivating '${batch.code}' requires its Branch, Course, and Academic Year to be active.`}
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
              {batch.isActive ? "Confirm Archive" : "Confirm Reactivate"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
