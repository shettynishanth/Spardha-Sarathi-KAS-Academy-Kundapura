"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, UserPlus } from "lucide-react";
import {
  admitStudentAction,
  type Stage3ActionState,
} from "@/app/erp/students/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface OptionBranch {
  id: string;
  code: string;
  name: string;
}

interface OptionYear {
  id: string;
  code: string;
  name: string;
  isCurrent: boolean;
}

interface OptionCourse {
  id: string;
  code: string;
  title: string;
  vertical: string;
}

interface OptionBatch {
  id: string;
  branchId: string;
  courseId: string;
  academicYearId: string;
  code: string;
  name: string;
}

interface StudentAdmissionFormProps {
  branches: OptionBranch[];
  academicYears: OptionYear[];
  courses: OptionCourse[];
  batches: OptionBatch[];
}

const INITIAL_STATE: Stage3ActionState = { ok: false };

export function StudentAdmissionForm({
  branches,
  academicYears,
  courses,
  batches,
}: StudentAdmissionFormProps) {
  const router = useRouter();
  const [state, action, isPending] = useActionState(
    admitStudentAction,
    INITIAL_STATE
  );

  const defaultBranchId = branches[0]?.id ?? "";
  const defaultYearId =
    academicYears.find((y) => y.isCurrent)?.id ?? academicYears[0]?.id ?? "";

  const [selectedBranchId, setSelectedBranchId] = useState(defaultBranchId);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [idDocFile, setIdDocFile] = useState<File | null>(null);
  const [eduDocFile, setEduDocFile] = useState<File | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  const hasRequiredSetup = branches.length > 0 && academicYears.length > 0;

  const filteredBatches = useMemo(() => {
    return batches.filter((b) => {
      if (selectedBranchId && b.branchId !== selectedBranchId) return false;
      if (selectedCourseId && b.courseId !== selectedCourseId) return false;
      return true;
    });
  }, [batches, selectedBranchId, selectedCourseId]);

  const handleBranchChange = (nextBranchId: string) => {
    setSelectedBranchId(nextBranchId);
    const valid = batches.some(
      (b) =>
        b.id === selectedBatchId &&
        (!nextBranchId || b.branchId === nextBranchId) &&
        (!selectedCourseId || b.courseId === selectedCourseId)
    );
    if (!valid) setSelectedBatchId("");
  };

  const handleCourseChange = (nextCourseId: string) => {
    setSelectedCourseId(nextCourseId);
    const valid = batches.some(
      (b) =>
        b.id === selectedBatchId &&
        (!selectedBranchId || b.branchId === selectedBranchId) &&
        (!nextCourseId || b.courseId === nextCourseId)
    );
    if (!valid) setSelectedBatchId("");
  };

  useEffect(() => {
    if (!state.ok || !state.createdId) return;
    const studentId = state.createdId;

    const uploadInitialDocs = async () => {
      const pendingUploads: { file: File; category: string; title: string }[] = [];
      if (photoFile) {
        pendingUploads.push({
          file: photoFile,
          category: "PROFILE_PHOTO",
          title: "Profile Photograph",
        });
      }
      if (idDocFile) {
        pendingUploads.push({
          file: idDocFile,
          category: "IDENTITY_PROOF",
          title: "Identity Document",
        });
      }
      if (eduDocFile) {
        pendingUploads.push({
          file: eduDocFile,
          category: "EDUCATIONAL_CERT",
          title: "Educational Document",
        });
      }

      let failedCount = 0;
      if (pendingUploads.length > 0) {
        setUploadNotice("Uploading attached documents to private vault...");
        for (const item of pendingUploads) {
          const fd = new FormData();
          fd.append("file", item.file);
          fd.append("ownerType", "STUDENT");
          fd.append("ownerId", studentId);
          fd.append("category", item.category);
          fd.append("title", item.title);
          try {
            const res = await fetch("/api/erp/documents/upload", {
              method: "POST",
              body: fd,
            });
            if (!res.ok) failedCount++;
          } catch {
            failedCount++;
          }
        }
      }

      if (failedCount > 0) {
        setUploadNotice(
          `Student admitted, but ${failedCount} document(s) could not be uploaded. Redirecting to profile Documents tab...`
        );
        setTimeout(() => router.push(`/erp/students/${studentId}`), 1800);
        return;
      }

      router.push(`/erp/students/${studentId}`);
    };

    void uploadInitialDocs();
  }, [state.ok, state.createdId, photoFile, idDocFile, eduDocFile, router]);

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <form action={action} className="space-y-8">
      {!hasRequiredSetup && (
        <div
          role="alert"
          className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-start gap-2.5"
        >
          <AlertCircle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
          <span>
            Configure at least one active Branch and Academic Year under Institute Settings before admitting students.
          </span>
        </div>
      )}

      {state.message && (
        <div
          role={state.ok ? "status" : "alert"}
          className={`rounded-md border p-4 text-sm flex items-start gap-2.5 ${
            state.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {state.ok ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="font-semibold">{state.message}</p>
            {uploadNotice && <p className="text-xs mt-1">{uploadNotice}</p>}
          </div>
        </div>
      )}

      {/* Section 1: Personal Information */}
      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="font-display text-lg font-bold text-navy-900">
            1. Personal Information
          </h2>
          <p className="text-xs text-slate-500">
            Leave Admission Number blank to auto-generate safely using atomic branch sequence counters.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="admissionNumber">Admission Number (Optional)</Label>
            <Input
              id="admissionNumber"
              name="admissionNumber"
              placeholder="Auto-generated if blank"
            />
            {state.fieldErrors?.admissionNumber && (
              <p className="text-xs text-red-600">{state.fieldErrors.admissionNumber[0]}</p>
            )}
          </div>

          <div className="space-y-1">
            <Label htmlFor="fullName">Full Name *</Label>
            <Input id="fullName" name="fullName" required />
            {state.fieldErrors?.fullName && (
              <p className="text-xs text-red-600">{state.fieldErrors.fullName[0]}</p>
            )}
          </div>

          <div className="space-y-1">
            <Label htmlFor="dateOfBirth">Date of Birth</Label>
            <Input id="dateOfBirth" name="dateOfBirth" type="date" />
          </div>

          <div className="space-y-1">
            <Label htmlFor="gender">Gender</Label>
            <select
              id="gender"
              name="gender"
              defaultValue="PREFER_NOT_TO_SAY"
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
              <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="email">Email Address *</Label>
            <Input id="email" name="email" type="email" required />
            {state.fieldErrors?.email && (
              <p className="text-xs text-red-600">{state.fieldErrors.email[0]}</p>
            )}
          </div>

          <div className="space-y-1">
            <Label htmlFor="phone">Mobile Number (10 Digits) *</Label>
            <Input id="phone" name="phone" type="tel" required />
            {state.fieldErrors?.phone && (
              <p className="text-xs text-red-600">{state.fieldErrors.phone[0]}</p>
            )}
          </div>

          <div className="space-y-1">
            <Label htmlFor="alternatePhone">Alternate Mobile</Label>
            <Input id="alternatePhone" name="alternatePhone" type="tel" />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="address">Residential Address *</Label>
            <Input id="address" name="address" required />
            {state.fieldErrors?.address && (
              <p className="text-xs text-red-600">{state.fieldErrors.address[0]}</p>
            )}
          </div>

          <div className="space-y-1">
            <Label htmlFor="city">City *</Label>
            <Input id="city" name="city" required />
          </div>

          <div className="space-y-1">
            <Label htmlFor="state">State *</Label>
            <Input id="state" name="state" required />
          </div>

          <div className="space-y-1">
            <Label htmlFor="pincode">PIN Code (6 Digits) *</Label>
            <Input id="pincode" name="pincode" required />
            {state.fieldErrors?.pincode && (
              <p className="text-xs text-red-600">{state.fieldErrors.pincode[0]}</p>
            )}
          </div>
        </div>
      </div>

      {/* Section 2: Academic Information */}
      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="font-display text-lg font-bold text-navy-900">
            2. Academic Information
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="branchId">Branch *</Label>
            <select
              id="branchId"
              name="branchId"
              value={selectedBranchId}
              onChange={(e) => handleBranchChange(e.target.value)}
              required
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              {branches.length === 0 && <option value="">No active branches configured</option>}
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="academicYearId">Academic Year *</Label>
            <select
              id="academicYearId"
              name="academicYearId"
              defaultValue={defaultYearId}
              required
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              {academicYears.length === 0 && (
                <option value="">No active academic years configured</option>
              )}
              {academicYears.map((ay) => (
                <option key={ay.id} value={ay.id}>
                  {ay.code} — {ay.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="courseId">Course</Label>
            <select
              id="courseId"
              name="courseId"
              value={selectedCourseId}
              onChange={(e) => handleCourseChange(e.target.value)}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="">Select Course (Optional)</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="batchId">Batch</Label>
            <select
              id="batchId"
              name="batchId"
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="">Select Batch (Optional)</option>
              {filteredBatches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="admissionDate">Admission Date *</Label>
            <Input
              id="admissionDate"
              name="admissionDate"
              type="date"
              defaultValue={todayIso}
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="academicStatus">Admission Status *</Label>
            <select
              id="academicStatus"
              name="academicStatus"
              defaultValue="ACTIVE"
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="previousEducation">Previous Education</Label>
            <Input
              id="previousEducation"
              name="previousEducation"
              placeholder="e.g. St. Xavier's College"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="qualification">Highest Qualification</Label>
            <Input
              id="qualification"
              name="qualification"
              placeholder="e.g. B.A. Political Science"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="targetExam">Target Exam</Label>
            <Input
              id="targetExam"
              name="targetExam"
              placeholder="e.g. UPSC CSE 2027"
            />
          </div>

          <div className="space-y-1 sm:col-span-2 lg:col-span-3">
            <Label htmlFor="initialPassword">
              Student Portal Initial Password (Optional, min 10 chars; secure random password generated if blank)
            </Label>
            <Input
              id="initialPassword"
              name="initialPassword"
              type="password"
              placeholder="Minimum 10 characters"
            />
          </div>
        </div>
      </div>

      {/* Section 3: Primary Guardian */}
      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="font-display text-lg font-bold text-navy-900">
            3. Primary Guardian Information
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="guardianFullName">Guardian Full Name *</Label>
            <Input id="guardianFullName" name="guardianFullName" required />
            {state.fieldErrors?.guardianFullName && (
              <p className="text-xs text-red-600">{state.fieldErrors.guardianFullName[0]}</p>
            )}
          </div>

          <div className="space-y-1">
            <Label htmlFor="guardianRelationship">Relationship *</Label>
            <select
              id="guardianRelationship"
              name="guardianRelationship"
              defaultValue="FATHER"
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="FATHER">Father</option>
              <option value="MOTHER">Mother</option>
              <option value="GUARDIAN">Guardian</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="guardianPhone">Guardian Mobile *</Label>
            <Input id="guardianPhone" name="guardianPhone" type="tel" required />
            {state.fieldErrors?.guardianPhone && (
              <p className="text-xs text-red-600">{state.fieldErrors.guardianPhone[0]}</p>
            )}
          </div>

          <div className="space-y-1">
            <Label htmlFor="guardianEmail">Guardian Email</Label>
            <Input id="guardianEmail" name="guardianEmail" type="email" />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="guardianAddress">Guardian Address</Label>
            <Input id="guardianAddress" name="guardianAddress" />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1 text-xs text-slate-700">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              name="guardianIsEmergencyContact"
              defaultChecked
              className="h-4 w-4"
            />
            <span>Designate as Emergency Contact</span>
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              name="createParentPortalAccount"
              className="h-4 w-4"
            />
            <span>Provision Parent Portal Account (requires Guardian Email)</span>
          </label>
        </div>
      </div>

      {/* Section 4: Initial Private Documents */}
      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="font-display text-lg font-bold text-navy-900">
            4. Photograph &amp; Supporting Documents (Private Storage)
          </h2>
          <p className="text-xs text-slate-500">
            Optional at initial entry; additional documents can be uploaded anytime from the student profile.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="admission-photo">Profile Photograph (JPG/PNG)</Label>
            <Input
              id="admission-photo"
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="admission-id-doc">Identity Document (PDF/Img)</Label>
            <Input
              id="admission-id-doc"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              onChange={(e) => setIdDocFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="admission-edu-doc">Educational Document (PDF/Img)</Label>
            <Input
              id="admission-edu-doc"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              onChange={(e) => setEduDocFile(e.target.files?.[0] ?? null)}
            />
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <Button
          type="submit"
          variant="accent"
          size="lg"
          disabled={isPending || !hasRequiredSetup}
        >
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Admitting Student...
            </>
          ) : (
            <>
              <UserPlus className="h-4 w-4" />
              Complete Student Admission
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
