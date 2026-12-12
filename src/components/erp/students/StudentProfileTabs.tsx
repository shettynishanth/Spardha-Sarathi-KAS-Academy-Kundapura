"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { GuardianRelation, StudentStatus } from "@prisma/client";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Shield,
  Star,
  Unlink,
} from "lucide-react";
import {
  changeStudentStatusAction,
  linkGuardianAction,
  setPrimaryGuardianAction,
  unlinkGuardianAction,
  updateStudentAction,
  type Stage3ActionState,
} from "@/app/erp/students/actions";
import type { StudentProfileAccessMode } from "@/lib/services/students";
import {
  formatAttendancePercentage,
  type AttendanceSummaryCounts,
} from "@/lib/services/attendance-scope";
import type { AttendanceStatusType } from "@/lib/validations/stage4c";
import { AttendanceStatusBadge } from "@/components/erp/attendance/AttendanceStatusBadge";
import { DocumentVault, type DocumentSummaryItem } from "@/components/erp/DocumentVault";
import {
  EnrollmentActionDialogs,
  type TransferEligibleBatch,
} from "@/components/erp/enrollments/EnrollmentActionDialogs";
import { PrivateAvatar } from "@/components/erp/PrivateAvatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface StudentProfileData {
  id: string;
  admissionNumber: string;
  fullName: string;
  email: string;
  phone: string | null;
  alternatePhone: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  previousEducation: string | null;
  qualification: string | null;
  targetExam: string | null;
  academicStatus: StudentStatus;
  admissionDate: string;
  photoDocumentId: string | null;
  branch: { id: string; code: string; name: string };
  academicYear: { id: string; code: string; name: string } | null;
  course: { id: string; code: string; title: string } | null;
  batch: { id: string; code: string; name: string; shift: string } | null;
  guardians: {
    id: string;
    relationship: GuardianRelation;
    isPrimaryContact: boolean;
    isEmergencyContact: boolean;
    receivesAlerts: boolean;
    guardian: {
      id: string;
      fullName: string;
      phone: string;
      email: string | null;
      address: string | null;
      hasPortalAccount: boolean;
    };
  }[];
  enrollmentHistory: {
    id: string;
    branchName: string;
    academicYearCode: string | null;
    courseTitle: string | null;
    batchName: string | null;
    effectiveFrom: string;
    effectiveTo: string | null;
    isCurrent: boolean;
    status: string;
    notes: string | null;
  }[];
  statusHistory: {
    id: string;
    previousStatus: StudentStatus;
    newStatus: StudentStatus;
    reason: string | null;
    changedByLabel: string;
    changedAt: string;
  }[];
  documents: DocumentSummaryItem[];
  auditLogs: {
    id: string;
    action: string;
    actorEmail: string | null;
    actorRole: string | null;
    createdAt: string;
  }[];
}

export interface StudentProfileAttendanceData {
  canView: boolean;
  isFacultyBatchRestricted: boolean;
  summary: AttendanceSummaryCounts;
  monthlySummaries: {
    month: string;
    summary: AttendanceSummaryCounts;
  }[];
  batchSummaries: {
    batchId: string;
    code: string;
    name: string;
    summary: AttendanceSummaryCounts;
  }[];
  records: {
    id: string;
    attendanceDate: string;
    status: AttendanceStatusType;
    remarks: string | null;
    lastCorrectionReason: string | null;
    batchCode: string;
    batchName: string;
    courseTitle: string;
    markedByName: string;
  }[];
}

interface StudentProfileTabsProps {
  student: StudentProfileData;
  accessMode: StudentProfileAccessMode;
  canEditStudent: boolean;
  canViewEnrollments?: boolean;
  canManageEnrollments?: boolean;
  canViewAttendanceRegister?: boolean;
  attendance?: StudentProfileAttendanceData;
  canManageGuardians: boolean;
  canViewDocuments: boolean;
  canUploadDocuments: boolean;
  canArchiveDocuments: boolean;
  branches: { id: string; code: string; name: string }[];
  academicYears: { id: string; code: string; name: string }[];
  courses: { id: string; code: string; title: string }[];
  batches: { id: string; branchId: string; courseId: string; code: string; name: string }[];
  enrollmentBatches?: TransferEligibleBatch[];
}

const INITIAL_STATE: Stage3ActionState = { ok: false };

function StatusBanner({ state }: { state: Stage3ActionState }) {
  if (!state.message) return null;
  return (
    <div
      role={state.ok ? "status" : "alert"}
      className={`rounded-md border p-3 text-xs flex items-start gap-2 ${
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
  );
}

export function StudentProfileTabs({
  student,
  accessMode,
  canEditStudent,
  canViewEnrollments = false,
  canManageEnrollments = false,
  canViewAttendanceRegister = false,
  attendance,
  canManageGuardians,
  canViewDocuments,
  canUploadDocuments,
  canArchiveDocuments,
  branches,
  academicYears,
  courses,
  batches,
  enrollmentBatches = [],
}: StudentProfileTabsProps) {
  const [updateState, updateAction, updatePending] = useActionState(
    updateStudentAction,
    INITIAL_STATE
  );
  const [statusState, statusAction, statusPending] = useActionState(
    changeStudentStatusAction,
    INITIAL_STATE
  );
  const [guardianState, guardianAction, guardianPending] = useActionState(
    linkGuardianAction,
    INITIAL_STATE
  );

  const router = useRouter();
  const statusFormRef = useRef<HTMLFormElement | null>(null);
  const [confirmStatusOpen, setConfirmStatusOpen] = useState(false);
  const [unlinkTarget, setUnlinkTarget] = useState<{
    guardianId: string;
    fullName: string;
  } | null>(null);
  const [guardianOpMsg, setGuardianOpMsg] = useState<Stage3ActionState | null>(null);
  const [guardianOpPending, startGuardianTransition] = useTransition();

  const [editBranchId, setEditBranchId] = useState(student.branch.id);
  const [editCourseId, setEditCourseId] = useState(student.course?.id ?? "");
  const [editBatchId, setEditBatchId] = useState(student.batch?.id ?? "");

  const filteredBatches = batches.filter((b) => {
    if (editBranchId && b.branchId !== editBranchId) return false;
    if (editCourseId && b.courseId !== editCourseId) return false;
    return true;
  });

  const handleBranchChange = (nextBranchId: string) => {
    setEditBranchId(nextBranchId);
    const stillValid = batches.some(
      (b) =>
        b.id === editBatchId &&
        (!nextBranchId || b.branchId === nextBranchId) &&
        (!editCourseId || b.courseId === editCourseId)
    );
    if (!stillValid) setEditBatchId("");
  };

  const handleCourseChange = (nextCourseId: string) => {
    setEditCourseId(nextCourseId);
    const stillValid = batches.some(
      (b) =>
        b.id === editBatchId &&
        (!editBranchId || b.branchId === editBranchId) &&
        (!nextCourseId || b.courseId === nextCourseId)
    );
    if (!stillValid) setEditBatchId("");
  };

  const isFullView = accessMode === "FULL";

  return (
    <div className="space-y-6">
      {/* Header Summary Card */}
      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <PrivateAvatar
            name={student.fullName}
            photoDocumentId={isFullView ? student.photoDocumentId : null}
            sizeClass="h-16 w-16 text-lg"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold text-navy-900">
                {student.fullName}
              </h1>
              <Badge variant="royal">{student.academicStatus}</Badge>
              {!isFullView && (
                <Badge variant="neutral" className="gap-1">
                  <Shield className="h-3 w-3" />
                  {accessMode === "FINANCIAL_LIMITED"
                    ? "Finance Limited View"
                    : "Academic Limited View"}
                </Badge>
              )}
            </div>
            <p className="text-sm text-slate-600 mt-1 tabular-nums">
              Admission No: <strong className="text-navy-900">{student.admissionNumber}</strong> • Branch:{" "}
              <strong className="text-navy-900">{student.branch.code}</strong>
              {student.course ? ` • ${student.course.title}` : ""}
            </p>
          </div>
        </div>

        <div className="text-xs text-slate-500 tabular-nums">
          <div>Admitted: {student.admissionDate}</div>
          <div>Session: {student.academicYear?.code ?? "—"}</div>
        </div>
      </div>

      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="flex flex-wrap h-auto justify-start gap-1 bg-slate-100 p-1.5">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          {isFullView && <TabsTrigger value="personal">Personal Details</TabsTrigger>}
          <TabsTrigger value="academic">Academic Details</TabsTrigger>
          {isFullView && <TabsTrigger value="guardians">Guardians</TabsTrigger>}
          {canViewDocuments && <TabsTrigger value="documents">Documents</TabsTrigger>}
          <TabsTrigger value="attendance">Attendance</TabsTrigger>
          <TabsTrigger value="exams">Examination Results</TabsTrigger>
          <TabsTrigger value="fees">Fees</TabsTrigger>
          {isFullView && <TabsTrigger value="activity">Activity History</TabsTrigger>}
        </TabsList>

        {/* Overview Tab */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-md border border-slate-200 bg-white p-6 space-y-3 shadow-sm">
              <h2 className="font-display text-base font-bold text-navy-900">
                Academic Snapshot
              </h2>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Branch</dt>
                  <dd className="font-semibold text-navy-900">{student.branch.name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Academic Year</dt>
                  <dd className="font-semibold text-navy-900">
                    {student.academicYear?.code ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Course</dt>
                  <dd className="font-semibold text-navy-900">
                    {student.course?.title ?? "Unassigned"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Batch</dt>
                  <dd className="font-semibold text-navy-900">
                    {student.batch ? `${student.batch.code} (${student.batch.shift})` : "Unassigned"}
                  </dd>
                </div>
              </dl>
            </div>

            {isFullView ? (
              <div className="rounded-md border border-slate-200 bg-white p-6 space-y-3 shadow-sm">
                <h2 className="font-display text-base font-bold text-navy-900">
                  Contact &amp; Primary Guardian
                </h2>
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">Email</dt>
                    <dd className="font-medium text-navy-900 break-all">{student.email}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Mobile</dt>
                    <dd className="font-medium text-navy-900 tabular-nums">
                      {student.phone ?? "—"}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-xs text-slate-500">Primary Guardian</dt>
                    <dd className="font-medium text-navy-900">
                      {student.guardians[0]
                        ? `${student.guardians[0].guardian.fullName} (${student.guardians[0].relationship}) — ${student.guardians[0].guardian.phone}`
                        : "No guardian linked"}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-6 space-y-2">
                <h2 className="font-display text-base font-bold text-navy-900">
                  Restricted Personal Information
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Personal address, phone, DOB, guardians, and KYC documents are hidden under least-privilege RBAC for your role.
                </p>
              </div>
            )}
          </div>
        </TabsContent>

        {/* Personal Details + Edit Form */}
        {isFullView && (
          <TabsContent value="personal" className="space-y-6">
            <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-navy-900">
                  Personal &amp; Contact Information
                </h2>
              </div>

              {canEditStudent ? (
                <form action={updateAction} className="space-y-4">
                  <StatusBanner state={updateState} />
                  <input type="hidden" name="studentId" value={student.id} />
                  <input type="hidden" name="branchId" value={student.branch.id} />
                  <input
                    type="hidden"
                    name="academicYearId"
                    value={student.academicYear?.id ?? ""}
                  />
                  <input type="hidden" name="courseId" value={student.course?.id ?? ""} />
                  <input type="hidden" name="batchId" value={student.batch?.id ?? ""} />

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor="edit-fullName">Full Name *</Label>
                      <Input
                        id="edit-fullName"
                        name="fullName"
                        defaultValue={student.fullName}
                        required
                      />
                      {updateState.fieldErrors?.fullName && (
                        <p className="text-xs text-red-600">{updateState.fieldErrors.fullName[0]}</p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="edit-dob">Date of Birth</Label>
                      <Input
                        id="edit-dob"
                        name="dateOfBirth"
                        type="date"
                        defaultValue={student.dateOfBirth ?? ""}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="edit-gender">Gender</Label>
                      <select
                        id="edit-gender"
                        name="gender"
                        defaultValue={student.gender ?? "PREFER_NOT_TO_SAY"}
                        className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
                      >
                        <option value="MALE">Male</option>
                        <option value="FEMALE">Female</option>
                        <option value="OTHER">Other</option>
                        <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="edit-phone">Mobile *</Label>
                      <Input
                        id="edit-phone"
                        name="phone"
                        defaultValue={student.phone ?? ""}
                        required
                      />
                      {updateState.fieldErrors?.phone && (
                        <p className="text-xs text-red-600">{updateState.fieldErrors.phone[0]}</p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="edit-altPhone">Alternate Mobile</Label>
                      <Input
                        id="edit-altPhone"
                        name="alternatePhone"
                        defaultValue={student.alternatePhone ?? ""}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="edit-targetExam">Target Exam</Label>
                      <Input
                        id="edit-targetExam"
                        name="targetExam"
                        defaultValue={student.targetExam ?? ""}
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor="edit-address">Address *</Label>
                      <Input
                        id="edit-address"
                        name="address"
                        defaultValue={student.address ?? ""}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="edit-city">City *</Label>
                      <Input
                        id="edit-city"
                        name="city"
                        defaultValue={student.city ?? ""}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="edit-state">State *</Label>
                      <Input
                        id="edit-state"
                        name="state"
                        defaultValue={student.state ?? ""}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="edit-pincode">PIN Code *</Label>
                      <Input
                        id="edit-pincode"
                        name="pincode"
                        defaultValue={student.pincode ?? ""}
                        required
                      />
                      {updateState.fieldErrors?.pincode && (
                        <p className="text-xs text-red-600">{updateState.fieldErrors.pincode[0]}</p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="edit-prevEdu">Previous Education</Label>
                      <Input
                        id="edit-prevEdu"
                        name="previousEducation"
                        defaultValue={student.previousEducation ?? ""}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="edit-qual">Qualification</Label>
                      <Input
                        id="edit-qual"
                        name="qualification"
                        defaultValue={student.qualification ?? ""}
                      />
                    </div>
                  </div>

                  <Button type="submit" size="sm" disabled={updatePending}>
                    {updatePending && <Loader2 className="h-4 w-4 animate-spin" />}
                    Save Personal Changes
                  </Button>
                </form>
              ) : (
                <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">Email</dt>
                    <dd className="font-medium text-navy-900">{student.email}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Mobile</dt>
                    <dd className="font-medium text-navy-900">{student.phone ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Date of Birth</dt>
                    <dd className="font-medium text-navy-900">{student.dateOfBirth ?? "—"}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-slate-500">Address</dt>
                    <dd className="font-medium text-navy-900">
                      {[student.address, student.city, student.state, student.pincode]
                        .filter(Boolean)
                        .join(", ") || "—"}
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          </TabsContent>
        )}

        {/* Academic Details & Enrolment History */}
        <TabsContent value="academic" className="space-y-6">
          {/* Active Batch Enrollment Summary & Controlled Transfer / Withdraw */}
          <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-navy-900">
                  Current Batch Allocation &amp; Enrollment Controls
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {student.batch
                    ? `Enrolled in ${student.batch.code} — ${student.batch.name} (${student.batch.shift})`
                    : "Student does not currently hold an active batch allocation."}
                </p>
              </div>

              {canManageEnrollments && isFullView && (
                <div className="flex flex-wrap items-center gap-2.5">
                  {!student.batch && student.academicStatus === "ACTIVE" && (
                    <Button asChild variant="accent" size="sm">
                      <Link
                        href={`/erp/enrollments/new?studentId=${student.id}&branchId=${student.branch.id}${
                          student.course ? `&courseId=${student.course.id}` : ""
                        }${
                          student.academicYear
                            ? `&academicYearId=${student.academicYear.id}`
                            : ""
                        }`}
                      >
                        Enroll into Batch
                      </Link>
                    </Button>
                  )}

                  <EnrollmentActionDialogs
                    studentId={student.id}
                    studentName={student.fullName}
                    admissionNumber={student.admissionNumber}
                    academicStatus={student.academicStatus}
                    currentBatch={student.batch}
                    currentCourseLabel={
                      student.course
                        ? `${student.course.code} — ${student.course.title}`
                        : null
                    }
                    currentEffectiveFrom={
                      student.enrollmentHistory.find((h) => h.isCurrent)
                        ?.effectiveFrom ?? null
                    }
                    hasActiveEnrollmentRow={student.enrollmentHistory.some(
                      (h) => h.isCurrent
                    )}
                    isWithdrawn={
                      !student.batch &&
                      !student.enrollmentHistory.some((h) => h.isCurrent) &&
                      student.enrollmentHistory[0]?.status === "WITHDRAWN"
                    }
                    eligibleBatches={enrollmentBatches}
                    canManage={canManageEnrollments}
                  />
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3 text-xs rounded-md border border-slate-200 bg-slate-50 p-3.5">
              <div>
                <span className="text-slate-500 block">Branch &amp; Session</span>
                <strong className="text-navy-900">
                  {student.branch.code} &bull; {student.academicYear?.code ?? "Unassigned"}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Assigned Course</span>
                <strong className="text-navy-900">
                  {student.course
                    ? `${student.course.code} — ${student.course.title}`
                    : "Unassigned"}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">Current Batch</span>
                <strong className="text-navy-900">
                  {student.batch
                    ? `${student.batch.code} — ${student.batch.name}`
                    : "Not allocated"}
                </strong>
              </div>
            </div>
          </div>

          {canEditStudent && isFullView && (
            <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <h2 className="font-display text-base font-bold text-navy-900">
                Update Branch, Course or Batch Assignment
              </h2>
              <form action={updateAction} className="space-y-4">
                <StatusBanner state={updateState} />
                <input type="hidden" name="studentId" value={student.id} />
                <input type="hidden" name="fullName" value={student.fullName} />
                <input type="hidden" name="phone" value={student.phone ?? ""} />
                <input type="hidden" name="alternatePhone" value={student.alternatePhone ?? ""} />
                <input type="hidden" name="dateOfBirth" value={student.dateOfBirth ?? ""} />
                <input
                  type="hidden"
                  name="gender"
                  value={student.gender ?? "PREFER_NOT_TO_SAY"}
                />
                <input type="hidden" name="address" value={student.address ?? ""} />
                <input type="hidden" name="city" value={student.city ?? ""} />
                <input type="hidden" name="state" value={student.state ?? ""} />
                <input type="hidden" name="pincode" value={student.pincode ?? ""} />
                <input
                  type="hidden"
                  name="previousEducation"
                  value={student.previousEducation ?? ""}
                />
                <input type="hidden" name="qualification" value={student.qualification ?? ""} />
                <input type="hidden" name="targetExam" value={student.targetExam ?? ""} />

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1">
                    <Label htmlFor="acad-branch">Branch</Label>
                    <select
                      id="acad-branch"
                      name="branchId"
                      value={editBranchId}
                      onChange={(e) => handleBranchChange(e.target.value)}
                      className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.code} — {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="acad-year">Academic Year</Label>
                    <select
                      id="acad-year"
                      name="academicYearId"
                      defaultValue={student.academicYear?.id ?? ""}
                      className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
                    >
                      <option value="">Unassigned</option>
                      {academicYears.map((ay) => (
                        <option key={ay.id} value={ay.id}>
                          {ay.code}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="acad-course">Course</Label>
                    <select
                      id="acad-course"
                      name="courseId"
                      value={editCourseId}
                      onChange={(e) => handleCourseChange(e.target.value)}
                      className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
                    >
                      <option value="">Unassigned</option>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="acad-batch">Batch</Label>
                    <select
                      id="acad-batch"
                      name="batchId"
                      value={editBatchId}
                      onChange={(e) => setEditBatchId(e.target.value)}
                      className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
                    >
                      <option value="">Unassigned</option>
                      {filteredBatches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.code} — {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <Button type="submit" size="sm" disabled={updatePending}>
                  {updatePending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Update Enrolment &amp; Log History
                </Button>
              </form>
            </div>
          )}

          <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <h2 className="font-display text-base font-bold text-navy-900">
              Admission &amp; Enrolment History
            </h2>
            {student.enrollmentHistory.length === 0 ? (
              <p className="text-sm text-slate-500">No enrolment history recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Effective From</th>
                      <th className="px-3 py-2.5">Effective To</th>
                      <th className="px-3 py-2.5">Branch</th>
                      <th className="px-3 py-2.5">Session</th>
                      <th className="px-3 py-2.5">Course</th>
                      <th className="px-3 py-2.5">Batch</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {student.enrollmentHistory.map((eh) => (
                      <tr key={eh.id}>
                        <td className="px-3 py-2.5 tabular-nums">
                          {canViewEnrollments && isFullView ? (
                            <Link
                              href={`/erp/enrollments/${eh.id}`}
                              className="font-medium text-navy-900 hover:text-royal-600"
                            >
                              {eh.effectiveFrom}
                            </Link>
                          ) : (
                            eh.effectiveFrom
                          )}
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-slate-600">
                          {eh.effectiveTo ?? "Present"}
                        </td>
                        <td className="px-3 py-2.5">{eh.branchName}</td>
                        <td className="px-3 py-2.5">{eh.academicYearCode ?? "—"}</td>
                        <td className="px-3 py-2.5">{eh.courseTitle ?? "—"}</td>
                        <td className="px-3 py-2.5">{eh.batchName ?? "—"}</td>
                        <td className="px-3 py-2.5">
                          <Badge variant={eh.isCurrent ? "royal" : "neutral"}>
                            {eh.isCurrent ? `Current (${eh.status})` : eh.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-slate-600 max-w-xs">
                          {eh.notes ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </TabsContent>

        {/* Guardians Tab */}
        {isFullView && (
          <TabsContent value="guardians" className="space-y-6">
            <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <h2 className="font-display text-base font-bold text-navy-900">
                Linked Guardians ({student.guardians.length})
              </h2>
              {student.guardians.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No guardians linked to this student yet.
                </p>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                {student.guardians.map((link) => (
                  <div
                    key={link.id}
                    className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-2 text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-navy-900">
                        {link.guardian.fullName}
                      </span>
                      <div className="flex gap-1.5">
                        <Badge variant="navyOutline">{link.relationship}</Badge>
                        {link.isPrimaryContact && <Badge variant="royal">Primary</Badge>}
                        {link.isEmergencyContact && (
                          <Badge variant="saffron">Emergency</Badge>
                        )}
                      </div>
                    </div>
                    <div className="text-xs text-slate-600 tabular-nums">
                      Phone: {link.guardian.phone}
                      {link.guardian.email ? ` • Email: ${link.guardian.email}` : ""}
                    </div>
                    {link.guardian.address && (
                      <div className="text-xs text-slate-500">
                        {link.guardian.address}
                      </div>
                    )}
                    <div className="text-[11px] font-medium text-slate-500 flex items-center justify-between gap-2 pt-1">
                      <span>
                        Parent Portal:{" "}
                        {link.guardian.hasPortalAccount
                          ? "Linked to Parent User Account"
                          : "Contact Only"}
                      </span>
                      {canManageGuardians && (
                        <div className="flex items-center gap-2">
                          {!link.isPrimaryContact && (
                            <button
                              type="button"
                              disabled={guardianOpPending}
                              onClick={() => {
                                startGuardianTransition(async () => {
                                  const res = await setPrimaryGuardianAction(
                                    student.id,
                                    link.guardian.id
                                  );
                                  setGuardianOpMsg(res);
                                  if (res.ok) router.refresh();
                                });
                              }}
                              className="inline-flex items-center gap-1 text-royal-600 hover:text-navy-900 font-semibold"
                            >
                              <Star className="h-3 w-3" />
                              Set Primary
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={guardianOpPending}
                            onClick={() =>
                              setUnlinkTarget({
                                guardianId: link.guardian.id,
                                fullName: link.guardian.fullName,
                              })
                            }
                            className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 font-semibold"
                          >
                            <Unlink className="h-3 w-3" />
                            Unlink
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                </div>
              )}
              {guardianOpMsg && <StatusBanner state={guardianOpMsg} />}
            </div>

            {canManageGuardians && (
              <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                <h2 className="font-display text-base font-bold text-navy-900">
                  Link Another Guardian or Enable Parent Portal
                </h2>
                <form action={guardianAction} className="space-y-4">
                  <StatusBanner state={guardianState} />
                  <input type="hidden" name="studentId" value={student.id} />

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor="g-name">Guardian Full Name *</Label>
                      <Input id="g-name" name="fullName" required />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="g-rel">Relationship *</Label>
                      <select
                        id="g-rel"
                        name="relationship"
                        defaultValue="MOTHER"
                        className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
                      >
                        <option value="FATHER">Father</option>
                        <option value="MOTHER">Mother</option>
                        <option value="GUARDIAN">Guardian</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="g-phone">Phone (10 Digits) *</Label>
                      <Input id="g-phone" name="phone" type="tel" required />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="g-email">Email</Label>
                      <Input id="g-email" name="email" type="email" />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor="g-address">Address</Label>
                      <Input id="g-address" name="address" />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-5 text-xs text-slate-700">
                    <label className="inline-flex items-center gap-2">
                      <input type="checkbox" name="isPrimaryContact" className="h-4 w-4" />
                      <span>Primary Contact</span>
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        name="isEmergencyContact"
                        defaultChecked
                        className="h-4 w-4"
                      />
                      <span>Emergency Contact</span>
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        name="receivesAlerts"
                        defaultChecked
                        className="h-4 w-4"
                      />
                      <span>Receives Alerts</span>
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        name="createParentPortalAccount"
                        className="h-4 w-4"
                      />
                      <span>Create/Link Parent Portal Login</span>
                    </label>
                  </div>

                  <div className="max-w-sm space-y-1">
                    <Label htmlFor="g-pass">
                      Parent Portal Initial Password (if creating login, min 10 chars)
                    </Label>
                    <Input id="g-pass" name="parentPassword" type="password" />
                  </div>

                  <Button type="submit" size="sm" disabled={guardianPending}>
                    {guardianPending && <Loader2 className="h-4 w-4 animate-spin" />}
                    Save &amp; Link Guardian
                  </Button>
                </form>
              </div>
            )}
          </TabsContent>
        )}

        {/* Documents Tab */}
        {canViewDocuments && (
          <TabsContent value="documents">
            <DocumentVault
              ownerType="STUDENT"
              ownerId={student.id}
              documents={student.documents}
              canUpload={canUploadDocuments}
              canArchive={canArchiveDocuments}
            />
          </TabsContent>
        )}

        {/* Future Module Integration Placeholders (No Fake Data) */}
        <TabsContent value="attendance" className="space-y-6">
          {!attendance?.canView ? (
            <div className="rounded-md border border-slate-200 bg-white p-8 space-y-2 shadow-sm">
              <h2 className="font-display text-lg font-bold text-navy-900">
                Student Attendance Records
              </h2>
              <p className="text-sm text-slate-600">
                Your current role does not hold permission to view student attendance records.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Attendance KPI Summary */}
              <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-navy-900">
                      Attendance Summary
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Formula: (Present + Late) / (Present + Absent + Late) &times; 100
                      &bull; On Leave excluded from denominator.
                      {attendance.isFacultyBatchRestricted &&
                        " (Scoped to your assigned batches)"}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div className="rounded border border-slate-200 bg-slate-50 p-3">
                    <span className="text-slate-500 block">Attendance %</span>
                    <strong className="text-lg text-navy-900 tabular-nums">
                      {formatAttendancePercentage(
                        attendance.summary.attendancePercentage
                      )}
                    </strong>
                  </div>
                  <div className="rounded border border-emerald-200 bg-emerald-50/70 p-3">
                    <span className="text-emerald-700 block">Present</span>
                    <strong className="text-lg text-emerald-800 tabular-nums">
                      {attendance.summary.present}
                    </strong>
                  </div>
                  <div className="rounded border border-red-200 bg-red-50/70 p-3">
                    <span className="text-red-700 block">Absent</span>
                    <strong className="text-lg text-red-800 tabular-nums">
                      {attendance.summary.absent}
                    </strong>
                  </div>
                  <div className="rounded border border-amber-200 bg-amber-50/70 p-3">
                    <span className="text-amber-800 block">Late</span>
                    <strong className="text-lg text-amber-900 tabular-nums">
                      {attendance.summary.late}
                    </strong>
                  </div>
                  <div className="rounded border border-slate-200 bg-slate-100/70 p-3">
                    <span className="text-slate-600 block">On Leave</span>
                    <strong className="text-lg text-navy-900 tabular-nums">
                      {attendance.summary.onLeave}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Monthly & Batch Breakdown */}
              {(attendance.monthlySummaries.length > 0 ||
                attendance.batchSummaries.length > 0) && (
                <div className="grid gap-6 lg:grid-cols-2">
                  {attendance.monthlySummaries.length > 0 && (
                    <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                      <h3 className="font-display text-sm font-bold text-navy-900">
                        Monthly Attendance Summary
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                            <tr>
                              <th className="px-3 py-2">Month</th>
                              <th className="px-3 py-2">P</th>
                              <th className="px-3 py-2">L</th>
                              <th className="px-3 py-2">A</th>
                              <th className="px-3 py-2">Leave</th>
                              <th className="px-3 py-2 text-right">%</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {attendance.monthlySummaries.map((m) => (
                              <tr key={m.month}>
                                <td className="px-3 py-2 font-medium tabular-nums">
                                  {m.month}
                                </td>
                                <td className="px-3 py-2 tabular-nums">
                                  {m.summary.present}
                                </td>
                                <td className="px-3 py-2 tabular-nums">
                                  {m.summary.late}
                                </td>
                                <td className="px-3 py-2 tabular-nums">
                                  {m.summary.absent}
                                </td>
                                <td className="px-3 py-2 tabular-nums">
                                  {m.summary.onLeave}
                                </td>
                                <td className="px-3 py-2 text-right font-semibold tabular-nums">
                                  {formatAttendancePercentage(
                                    m.summary.attendancePercentage
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {attendance.batchSummaries.length > 0 && (
                    <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-3">
                      <h3 className="font-display text-sm font-bold text-navy-900">
                        Batch-wise Attendance History
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                            <tr>
                              <th className="px-3 py-2">Batch</th>
                              <th className="px-3 py-2">P+L / Elig.</th>
                              <th className="px-3 py-2">Leave</th>
                              <th className="px-3 py-2 text-right">%</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {attendance.batchSummaries.map((b) => (
                              <tr key={b.batchId}>
                                <td className="px-3 py-2 font-medium text-navy-900">
                                  {b.code} — {b.name}
                                </td>
                                <td className="px-3 py-2 tabular-nums">
                                  {b.summary.present + b.summary.late} /{" "}
                                  {b.summary.eligibleDenominator}
                                </td>
                                <td className="px-3 py-2 tabular-nums">
                                  {b.summary.onLeave}
                                </td>
                                <td className="px-3 py-2 text-right font-semibold tabular-nums">
                                  {formatAttendancePercentage(
                                    b.summary.attendancePercentage
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Date-wise Attendance Log */}
              <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                <h3 className="font-display text-base font-bold text-navy-900">
                  Date-wise Attendance History ({attendance.records.length})
                </h3>
                {attendance.records.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No attendance records have been recorded for this student yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2.5">Date</th>
                          <th className="px-3 py-2.5">Batch</th>
                          <th className="px-3 py-2.5">Status</th>
                          <th className="px-3 py-2.5">Marked By</th>
                          <th className="px-3 py-2.5">Remarks / Correction</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {attendance.records.map((rec) => (
                          <tr key={rec.id} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2.5 tabular-nums font-medium">
                              {canViewAttendanceRegister ? (
                                <Link
                                  href={`/erp/attendance/${rec.id}`}
                                  className="text-navy-900 hover:text-royal-600"
                                >
                                  {rec.attendanceDate}
                                </Link>
                              ) : (
                                rec.attendanceDate
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {rec.batchCode} — {rec.batchName}
                            </td>
                            <td className="px-3 py-2.5">
                              <AttendanceStatusBadge status={rec.status} />
                            </td>
                            <td className="px-3 py-2.5 text-slate-700">
                              {rec.markedByName}
                            </td>
                            <td className="px-3 py-2.5 text-xs text-slate-600">
                              {rec.remarks ?? "—"}
                              {rec.lastCorrectionReason && (
                                <div className="text-[11px] text-amber-800 mt-0.5">
                                  Correction: {rec.lastCorrectionReason}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="exams">
          <div className="rounded-md border border-slate-200 bg-white p-8 space-y-2 shadow-sm">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-saffron-700">
              <Clock className="h-4 w-4" />
              <span>Future Integration Stage</span>
            </div>
            <h2 className="font-display text-lg font-bold text-navy-900">
              Examination Results &amp; Ranks
            </h2>
            <p className="text-sm text-slate-600">
              Published mock test scores, batch ranks, and answer evaluation feedback will appear here once the Examination module is implemented.
            </p>
          </div>
        </TabsContent>

        <TabsContent value="fees">
          <div className="rounded-md border border-slate-200 bg-white p-8 space-y-2 shadow-sm">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-saffron-700">
              <Clock className="h-4 w-4" />
              <span>Future Integration Stage</span>
            </div>
            <h2 className="font-display text-lg font-bold text-navy-900">
              Student Fee Ledger &amp; Receipts
            </h2>
            <p className="text-sm text-slate-600">
              Fee accounts, installment schedules, and sequential PDF receipts will appear here once the Finance module is implemented.
            </p>
          </div>
        </TabsContent>

        {/* Activity History & Status Change */}
        {isFullView && (
          <TabsContent value="activity" className="space-y-6">
            {canEditStudent && (
              <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                <h2 className="font-display text-base font-bold text-navy-900">
                  Update Student Academic Status
                </h2>
                <form ref={statusFormRef} action={statusAction} className="space-y-4">
                  <StatusBanner state={statusState} />
                  <input type="hidden" name="studentId" value={student.id} />
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor="st-new">New Status *</Label>
                      <select
                        id="st-new"
                        name="newStatus"
                        defaultValue={student.academicStatus}
                        className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
                      >
                        <option value="ACTIVE">Active</option>
                        <option value="INACTIVE">Inactive</option>
                        <option value="COMPLETED">Completed</option>
                        <option value="TRANSFERRED">Transferred</option>
                        <option value="SUSPENDED">Suspended</option>
                      </select>
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor="st-reason">Reason for Change *</Label>
                      <Input
                        id="st-reason"
                        name="reason"
                        placeholder="e.g. Transferred to Delhi Centre or Course Completed"
                        required
                      />
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="accent"
                    disabled={statusPending}
                    onClick={() => {
                      if (!statusFormRef.current?.reportValidity()) return;
                      setConfirmStatusOpen(true);
                    }}
                  >
                    {statusPending && <Loader2 className="h-4 w-4 animate-spin" />}
                    Apply Status Change
                  </Button>
                </form>
              </div>
            )}

            <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <h2 className="font-display text-base font-bold text-navy-900">
                Status Change History
              </h2>
              {student.statusHistory.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No status changes recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs sm:text-sm">
                  {student.statusHistory.map((h) => (
                    <div key={h.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-navy-900">
                          {h.previousStatus} → {h.newStatus}
                        </span>
                        <span className="text-slate-600">
                          {h.reason ? ` • ${h.reason}` : ""} ({h.changedByLabel})
                        </span>
                      </div>
                      <span className="text-slate-400 tabular-nums">{h.changedAt}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {student.auditLogs.length > 0 && (
              <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
                <h2 className="font-display text-base font-bold text-navy-900">
                  Audit Log Trail
                </h2>
                <div className="divide-y divide-slate-100 text-xs">
                  {student.auditLogs.map((log) => (
                    <div key={log.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-navy-900">{log.action}</span>
                        <span className="text-slate-500">
                          {" "}
                          by {log.actorEmail ?? "System"} ({log.actorRole ?? "—"})
                        </span>
                      </div>
                      <span className="text-slate-400 tabular-nums">{log.createdAt}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>
        )}
      </Tabs>

      {/* Confirmation Dialog: Student Status Change */}
      <Dialog open={confirmStatusOpen} onOpenChange={setConfirmStatusOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Student Status Change</DialogTitle>
            <DialogDescription>
              This transition is recorded permanently in Student Status History and Audit Logs.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmStatusOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="accent"
              onClick={() => {
                setConfirmStatusOpen(false);
                statusFormRef.current?.requestSubmit();
              }}
            >
              Confirm Change
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog: Unlink Guardian */}
      <Dialog open={Boolean(unlinkTarget)} onOpenChange={() => setUnlinkTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Unlink Guardian?</DialogTitle>
            <DialogDescription>
              Remove &ldquo;{unlinkTarget?.fullName}&rdquo; from {student.fullName}&apos;s guardian list? This removes their ward-level portal association for this student.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setUnlinkTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="accent"
              disabled={guardianOpPending}
              onClick={() => {
                if (!unlinkTarget) return;
                const gid = unlinkTarget.guardianId;
                startGuardianTransition(async () => {
                  const res = await unlinkGuardianAction(student.id, gid);
                  setUnlinkTarget(null);
                  setGuardianOpMsg(res);
                  if (res.ok) router.refresh();
                });
              }}
            >
              {guardianOpPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm Unlink
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
