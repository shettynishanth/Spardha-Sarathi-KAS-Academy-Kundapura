"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Power,
  PowerOff,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  toggleExaminationActiveAction,
  type Stage4DActionState,
} from "@/app/erp/exams/actions";
import type {
  ExamResultStatusValue,
  ExamTypeValue,
} from "@/lib/validations/stage4d";
import {
  ExaminationForm,
  type ExamFormAcademicYearOption,
  type ExamFormBatchOption,
  type ExamFormBranchOption,
  type ExamFormCourseOption,
} from "@/components/erp/exams/ExaminationForm";
import {
  ExamActiveBadge,
  ExamResultStatusBadge,
  ExamTypeBadge,
} from "@/components/erp/exams/ExamStatusBadges";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export interface ExaminationDetailViewData {
  id: string;
  code: string;
  name: string;
  examType: ExamTypeValue;
  description: string | null;
  startDate: string;
  endDate: string;
  registrationDeadline: string | null;
  isActive: boolean;
  resultStatus: ExamResultStatusValue;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  publishedAt: string | null;
  lastDecisionReason: string | null;
  branch: { id: string; code: string; name: string; city: string; isActive: boolean };
  academicYear: {
    id: string;
    code: string;
    name: string;
    startDate: string;
    endDate: string;
    isCurrent: boolean;
    isActive: boolean;
  };
  course: {
    id: string;
    code: string;
    title: string;
    vertical: string;
    isActive: boolean;
  };
  batch: {
    id: string;
    code: string;
    name: string;
    shift: string;
    isActive: boolean;
  } | null;
  createdBy: { fullName: string; email: string };
  submittedBy: { fullName: string; email: string } | null;
  reviewedBy: { fullName: string; email: string } | null;
  approvedBy: { fullName: string; email: string } | null;
  publishedBy: { fullName: string; email: string } | null;
  counts: {
    subjects: number;
    registrations: number;
    marks: number;
    studentResults: number;
  };
  auditLogs: {
    id: string;
    action: string;
    actorEmail: string | null;
    actorRole: string | null;
    createdAt: string;
  }[];
}

interface ExaminationDetailViewProps {
  examination: ExaminationDetailViewData;
  branches: ExamFormBranchOption[];
  academicYears: ExamFormAcademicYearOption[];
  courses: ExamFormCourseOption[];
  batches: ExamFormBatchOption[];
  canManage: boolean;
  canAudit: boolean;
  hierarchyLocked: boolean;
  isPortalOnlyView: boolean;
}

function getEditLockInfo(status: ExamResultStatusValue): {
  locked: boolean;
  reason?: string;
} {
  if (status === "APPROVED" || status === "PUBLISHED") {
    return {
      locked: true,
      reason:
        "Approved and published examinations protect academic metadata against alteration. Only active/inactive status toggling is allowed.",
    };
  }
  if (status === "MARKS_SUBMITTED" || status === "UNDER_REVIEW") {
    return {
      locked: true,
      reason:
        "Examinations with submitted marks or currently under review cannot be edited until returned for correction.",
    };
  }
  return { locked: false };
}

export function ExaminationDetailView({
  examination,
  branches,
  academicYears,
  courses,
  batches,
  canManage,
  canAudit,
  hierarchyLocked,
  isPortalOnlyView,
}: ExaminationDetailViewProps) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [feedback, setFeedback] = useState<Stage4DActionState | null>(null);
  const [isPending, startTransition] = useTransition();

  const editLockInfo = getEditLockInfo(examination.resultStatus);

  const handleToggleActive = () => {
    const targetActive = !examination.isActive;
    startTransition(async () => {
      const res = await toggleExaminationActiveAction(
        examination.id,
        targetActive
      );
      setFeedback(res);
      setConfirmOpen(false);
      if (res.ok) {
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Header Summary Card */}
      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold text-navy-900">
              {examination.name}
            </h1>
            <ExamActiveBadge isActive={examination.isActive} />
            <ExamTypeBadge examType={examination.examType} />
            <ExamResultStatusBadge status={examination.resultStatus} />
          </div>
          <p className="text-sm text-slate-600 tabular-nums">
            Code: <strong className="text-navy-900">{examination.code}</strong> •{" "}
            {examination.branch.code} — {examination.branch.name} •{" "}
            {examination.academicYear.code} • {examination.course.title}
            {examination.batch
              ? ` • Batch ${examination.batch.code}`
              : " • All Batches (Course-Wide)"}
          </p>
        </div>

        {canManage && !isPortalOnlyView && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant={examination.isActive ? "outline" : "accent"}
              size="sm"
              disabled={isPending}
              onClick={() => setConfirmOpen(true)}
            >
              {examination.isActive ? (
                <>
                  <PowerOff className="h-4 w-4" />
                  Deactivate Exam
                </>
              ) : (
                <>
                  <Power className="h-4 w-4" />
                  Activate Exam
                </>
              )}
            </Button>
          </div>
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

      {/* Key Metrics Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Schedule Window</span>
            <CalendarDays className="h-4 w-4 text-royal-600" />
          </div>
          <div className="mt-2 font-display text-base font-bold text-navy-900 tabular-nums">
            {examination.startDate} to {examination.endDate}
          </div>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {examination.registrationDeadline
              ? `Reg. Deadline: ${examination.registrationDeadline}`
              : "No registration deadline set"}
          </p>
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Subjects Configured</span>
            <BookOpenCheck className="h-4 w-4 text-royal-600" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-navy-900 tabular-nums">
            {examination.counts.subjects}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Scheduled papers for this exam
          </p>
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Registered Students</span>
            <Users className="h-4 w-4 text-royal-600" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-navy-900 tabular-nums">
            {examination.counts.registrations}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Active student registrations
          </p>
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Evaluation Progress</span>
            <ClipboardList className="h-4 w-4 text-royal-600" />
          </div>
          <div className="mt-2">
            <ExamResultStatusBadge status={examination.resultStatus} />
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {examination.counts.marks} mark row(s) •{" "}
            {examination.counts.studentResults} computed result(s)
          </p>
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1 bg-slate-100 p-1">
          <TabsTrigger value="overview">Overview &amp; Roadmap</TabsTrigger>
          {canManage && !isPortalOnlyView && (
            <TabsTrigger value="edit">Edit Definition</TabsTrigger>
          )}
          {canAudit && !isPortalOnlyView && (
            <TabsTrigger value="audit">Audit History</TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <h2 className="font-display text-base font-bold text-navy-900">
                Examination Information
              </h2>

              <dl className="grid gap-4 sm:grid-cols-2 text-sm">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Examination Code
                  </dt>
                  <dd className="mt-1 font-medium text-navy-900 tabular-nums">
                    {examination.code}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Examination Type
                  </dt>
                  <dd className="mt-1">
                    <ExamTypeBadge examType={examination.examType} />
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Branch
                  </dt>
                  <dd className="mt-1 text-navy-900">
                    {examination.branch.code} — {examination.branch.name}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Academic Year
                  </dt>
                  <dd className="mt-1 text-navy-900 tabular-nums">
                    {examination.academicYear.code} ({examination.academicYear.name})
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Course
                  </dt>
                  <dd className="mt-1 text-navy-900">
                    {examination.course.code} — {examination.course.title}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Batch Scope
                  </dt>
                  <dd className="mt-1 text-navy-900">
                    {examination.batch
                      ? `${examination.batch.code} — ${examination.batch.name} (${examination.batch.shift})`
                      : "All Batches (Course-Wide Examination)"}
                  </dd>
                </div>
              </dl>

              <div className="pt-2 border-t border-slate-100">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Description &amp; Notes
                </div>
                <p className="mt-1.5 text-sm text-slate-700 whitespace-pre-line">
                  {examination.description ??
                    "No description or syllabus notes recorded for this examination."}
                </p>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-royal-600" />
                <h2 className="font-display text-base font-bold text-navy-900">
                  Workflow &amp; Publication Metadata
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                Protected server-controlled workflow and governance timestamps.
              </p>

              <dl className="space-y-3 text-xs">
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Current Workflow Status</dt>
                  <dd>
                    <ExamResultStatusBadge status={examination.resultStatus} />
                  </dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Created By</dt>
                  <dd className="text-right font-medium text-navy-900">
                    {examination.createdBy.fullName}
                    <span className="block text-[11px] font-normal text-slate-500 tabular-nums">
                      {examination.createdAt.slice(0, 16).replace("T", " ")} UTC
                    </span>
                  </dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Submitted For Review</dt>
                  <dd className="text-right text-navy-900">
                    {examination.submittedBy
                      ? `${examination.submittedBy.fullName} (${examination.submittedAt?.slice(0, 10) ?? ""})`
                      : "Pending"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Reviewed By</dt>
                  <dd className="text-right text-navy-900">
                    {examination.reviewedBy
                      ? `${examination.reviewedBy.fullName} (${examination.reviewedAt?.slice(0, 10) ?? ""})`
                      : "Pending"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                  <dt className="text-slate-500">Approved By</dt>
                  <dd className="text-right text-navy-900">
                    {examination.approvedBy
                      ? `${examination.approvedBy.fullName} (${examination.approvedAt?.slice(0, 10) ?? ""})`
                      : "Pending"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Published By</dt>
                  <dd className="text-right text-navy-900">
                    {examination.publishedBy
                      ? `${examination.publishedBy.fullName} (${examination.publishedAt?.slice(0, 10) ?? ""})`
                      : "Not Published"}
                  </dd>
                </div>
                {examination.lastDecisionReason && (
                  <div className="rounded bg-slate-50 border border-slate-200 p-2.5 text-slate-700">
                    <span className="font-semibold block text-navy-900">
                      Last Workflow Note
                    </span>
                    {examination.lastDecisionReason}
                  </div>
                )}
              </dl>
            </div>
          </div>

          {!isPortalOnlyView && (
            <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <div>
                <h2 className="font-display text-base font-bold text-navy-900">
                  Upcoming Stage 4D Examination Modules
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Structured workflow areas reserved for upcoming Stage 4D implementation phases.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    title: "Subjects & Papers",
                    subtitle: `${examination.counts.subjects} subject(s) configured`,
                    stage: "Upcoming Phase",
                  },
                  {
                    title: "Student Registrations",
                    subtitle: `${examination.counts.registrations} eligible candidate(s)`,
                    stage: "Upcoming Phase",
                  },
                  {
                    title: "Marks Entry & Review",
                    subtitle: `${examination.counts.marks} recorded entry(s)`,
                    stage: "Upcoming Phase",
                  },
                  {
                    title: "Results & Approval",
                    subtitle: `${examination.counts.studentResults} computed result(s)`,
                    stage: "Upcoming Phase",
                  },
                ].map((mod) => (
                  <div
                    key={mod.title}
                    className="rounded-md border border-dashed border-slate-300 bg-slate-50/70 p-4 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-navy-900">
                        {mod.title}
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        {mod.stage}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 tabular-nums">
                      {mod.subtitle}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </TabsContent>

        {canManage && !isPortalOnlyView && (
          <TabsContent value="edit">
            <ExaminationForm
              mode="edit"
              branches={branches}
              academicYears={academicYears}
              courses={courses}
              batches={batches}
              hierarchyLocked={hierarchyLocked}
              editLocked={editLockInfo.locked}
              editLockReason={editLockInfo.reason}
              initialData={{
                examinationId: examination.id,
                code: examination.code,
                name: examination.name,
                examType: examination.examType,
                description: examination.description ?? "",
                branchId: examination.branch.id,
                academicYearId: examination.academicYear.id,
                courseId: examination.course.id,
                batchId: examination.batch?.id ?? "",
                startDate: examination.startDate,
                endDate: examination.endDate,
                registrationDeadline: examination.registrationDeadline ?? "",
                isActive: examination.isActive,
              }}
            />
          </TabsContent>
        )}

        {canAudit && !isPortalOnlyView && (
          <TabsContent value="audit">
            <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <h2 className="font-display text-base font-bold text-navy-900">
                Examination Audit History
              </h2>
              {examination.auditLogs.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No audit entries recorded for this examination yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {examination.auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-navy-900">
                          {log.action}
                        </span>
                        <span className="text-slate-500">
                          {" "}
                          • {log.actorEmail ?? "System"}
                          {log.actorRole ? ` (${log.actorRole})` : ""}
                        </span>
                      </div>
                      <span className="text-slate-400 tabular-nums">
                        {log.createdAt.slice(0, 16).replace("T", " ")} UTC
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </TabsContent>
        )}
      </Tabs>

      {/* Activation / Deactivation Confirmation Dialog */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {examination.isActive
                ? `Deactivate Examination ${examination.code}?`
                : `Activate Examination ${examination.code}?`}
            </DialogTitle>
            <DialogDescription>
              {examination.isActive
                ? "Deactivating hides this examination from active test schedules while preserving all historical data. Examinations are never deleted."
                : "Activating makes this examination available in active examination schedules within its authorized branch and course."}
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={examination.isActive ? "outline" : "accent"}
              disabled={isPending}
              onClick={handleToggleActive}
            >
              {examination.isActive ? "Confirm Deactivate" : "Confirm Activate"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
