"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import type { EmploymentStatus, EmploymentType } from "@prisma/client";
import {
  registerFacultyAction,
  updateFacultyAction,
} from "@/app/erp/faculty/actions";
import type { Stage3ActionState } from "@/app/erp/students/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface FacultyFormProps {
  mode: "create" | "edit";
  branches: { id: string; code: string; name: string }[];
  initialData?: {
    facultyId: string;
    employeeCode: string;
    fullName: string;
    email: string;
    phone: string;
    alternatePhone: string;
    address: string;
    designation: string;
    department: string;
    qualifications: string;
    specialization: string;
    subjectsCsv: string;
    experienceYears: number;
    joiningDate: string;
    branchId: string;
    employmentType: EmploymentType;
    status: EmploymentStatus;
    bioPublic: string;
    isFeaturedPublic: boolean;
  };
}

const INITIAL_STATE: Stage3ActionState = { ok: false };

export function FacultyForm({ mode, branches, initialData }: FacultyFormProps) {
  const router = useRouter();
  const actionFn = mode === "create" ? registerFacultyAction : updateFacultyAction;
  const [state, action, isPending] = useActionState(actionFn, INITIAL_STATE);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [idDocFile, setIdDocFile] = useState<File | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  const hasBranches = branches.length > 0;

  useEffect(() => {
    if (!state.ok) return;
    if (mode === "create" && state.createdId) {
      const facultyId = state.createdId;
      const uploadInitial = async () => {
        let failedCount = 0;
        if (photoFile) {
          const fd = new FormData();
          fd.append("file", photoFile);
          fd.append("ownerType", "FACULTY");
          fd.append("ownerId", facultyId);
          fd.append("category", "PROFILE_PHOTO");
          fd.append("title", "Faculty Portrait");
          try {
            const res = await fetch("/api/erp/documents/upload", { method: "POST", body: fd });
            if (!res.ok) failedCount++;
          } catch {
            failedCount++;
          }
        }
        if (idDocFile) {
          const fd = new FormData();
          fd.append("file", idDocFile);
          fd.append("ownerType", "FACULTY");
          fd.append("ownerId", facultyId);
          fd.append("category", "EDUCATIONAL_CERT");
          fd.append("title", "Qualification / ID Document");
          try {
            const res = await fetch("/api/erp/documents/upload", { method: "POST", body: fd });
            if (!res.ok) failedCount++;
          } catch {
            failedCount++;
          }
        }
        if (failedCount > 0) {
          setUploadNotice(
            `Faculty registered, but ${failedCount} document(s) failed to upload. Redirecting to profile Documents tab...`
          );
          setTimeout(() => router.push(`/erp/faculty/${facultyId}`), 1800);
          return;
        }
        router.push(`/erp/faculty/${facultyId}`);
      };
      void uploadInitial();
    } else if (mode === "edit") {
      router.refresh();
    }
  }, [state.ok, state.createdId, mode, photoFile, idDocFile, router]);

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <form action={action} className="space-y-6">
      {!hasBranches && (
        <div
          role="alert"
          className="rounded-md border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900 flex items-start gap-2.5"
        >
          <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <span>Configure at least one active Branch under Settings before saving faculty records.</span>
        </div>
      )}

      {mode === "edit" && initialData && (
        <input type="hidden" name="facultyId" value={initialData.facultyId} />
      )}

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
          <div>
            <span>{state.message}</span>
            {uploadNotice && <p className="text-xs mt-1">{uploadNotice}</p>}
          </div>
        </div>
      )}

      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <h2 className="font-display text-base font-bold text-navy-900 border-b border-slate-100 pb-2.5">
          Personal &amp; Employment Details
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {mode === "create" && (
            <div className="space-y-1">
              <Label htmlFor="fac-emp">Employee ID (Optional)</Label>
              <Input
                id="fac-emp"
                name="employeeCode"
                placeholder="Auto-generated if blank"
              />
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor="fac-name">Full Name *</Label>
            <Input
              id="fac-name"
              name="fullName"
              defaultValue={initialData?.fullName ?? ""}
              required
            />
            {state.fieldErrors?.fullName && (
              <p className="text-xs text-red-600">{state.fieldErrors.fullName[0]}</p>
            )}
          </div>

          {mode === "create" && (
            <div className="space-y-1">
              <Label htmlFor="fac-email">Email *</Label>
              <Input
                id="fac-email"
                name="email"
                type="email"
                defaultValue={initialData?.email ?? ""}
                required
              />
              {state.fieldErrors?.email && (
                <p className="text-xs text-red-600">{state.fieldErrors.email[0]}</p>
              )}
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor="fac-phone">Mobile Number *</Label>
            <Input
              id="fac-phone"
              name="phone"
              defaultValue={initialData?.phone ?? ""}
              required
            />
            {state.fieldErrors?.phone && (
              <p className="text-xs text-red-600">{state.fieldErrors.phone[0]}</p>
            )}
          </div>

          <div className="space-y-1">
            <Label htmlFor="fac-alt">Alternate Phone</Label>
            <Input
              id="fac-alt"
              name="alternatePhone"
              defaultValue={initialData?.alternatePhone ?? ""}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="fac-branch">Primary Branch *</Label>
            <select
              id="fac-branch"
              name="branchId"
              defaultValue={initialData?.branchId ?? branches[0]?.id ?? ""}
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
            <Label htmlFor="fac-desig">Designation *</Label>
            <Input
              id="fac-desig"
              name="designation"
              defaultValue={initialData?.designation ?? ""}
              placeholder="e.g. Senior Faculty – Polity"
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="fac-dept">Department</Label>
            <Input
              id="fac-dept"
              name="department"
              defaultValue={initialData?.department ?? "Academics"}
            />
          </div>

          {mode === "create" && (
            <div className="space-y-1">
              <Label htmlFor="fac-join">Joining Date *</Label>
              <Input
                id="fac-join"
                name="joiningDate"
                type="date"
                defaultValue={initialData?.joiningDate ?? todayIso}
                required
              />
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor="fac-emptype">Employment Type *</Label>
            <select
              id="fac-emptype"
              name="employmentType"
              defaultValue={initialData?.employmentType ?? "FULL_TIME"}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="FULL_TIME">Full Time</option>
              <option value="PART_TIME">Part Time</option>
              <option value="VISITING">Visiting</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="fac-status">Employment Status *</Label>
            <select
              id="fac-status"
              name="status"
              defaultValue={initialData?.status ?? "ACTIVE"}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="ACTIVE">Active</option>
              <option value="ON_LEAVE">On Leave</option>
              <option value="RESIGNED">Resigned</option>
              <option value="TERMINATED">Terminated</option>
            </select>
          </div>

          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="fac-address">Address</Label>
            <Input
              id="fac-address"
              name="address"
              defaultValue={initialData?.address ?? ""}
            />
          </div>
        </div>
      </div>

      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <h2 className="font-display text-base font-bold text-navy-900 border-b border-slate-100 pb-2.5">
          Academic Qualifications &amp; Subjects
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="fac-qual">Qualifications *</Label>
            <Input
              id="fac-qual"
              name="qualifications"
              defaultValue={initialData?.qualifications ?? ""}
              placeholder="e.g. Ph.D. Political Science"
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="fac-spec">Specialization *</Label>
            <Input
              id="fac-spec"
              name="specialization"
              defaultValue={initialData?.specialization ?? ""}
              placeholder="e.g. Constitutional Law & Governance"
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="fac-subj">Subjects Taught (Comma-Separated) *</Label>
            <Input
              id="fac-subj"
              name="subjectsCsv"
              defaultValue={initialData?.subjectsCsv ?? ""}
              placeholder="Indian Polity, Governance, Ethics"
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="fac-exp">Experience (Years)</Label>
            <Input
              id="fac-exp"
              name="experienceYears"
              type="number"
              min={0}
              max={60}
              defaultValue={initialData?.experienceYears ?? 0}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="fac-bio">Academic Bio</Label>
            <Textarea
              id="fac-bio"
              name="bioPublic"
              defaultValue={initialData?.bioPublic ?? ""}
              placeholder="Brief academic biography..."
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            name="isFeaturedPublic"
            defaultChecked={initialData?.isFeaturedPublic ?? false}
            className="h-4 w-4"
          />
          <span>Eligible for Public Website Faculty Spotlight</span>
        </label>

        {mode === "create" && (
          <div className="grid gap-4 sm:grid-cols-3 pt-2 border-t border-slate-100">
            <div className="space-y-1">
              <Label htmlFor="fac-pass">Initial Portal Password (Optional)</Label>
              <Input
                id="fac-pass"
                name="initialPassword"
                type="password"
                placeholder="Min 10 characters"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="fac-photo">Photograph (JPG/PNG)</Label>
              <Input
                id="fac-photo"
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="fac-doc">Qualification / ID Document</Label>
              <Input
                id="fac-doc"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                onChange={(e) => setIdDocFile(e.target.files?.[0] ?? null)}
              />
            </div>
          </div>
        )}
      </div>

      <Button type="submit" variant="accent" disabled={isPending || !hasBranches}>
        {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        {mode === "create" ? "Register Faculty Member" : "Save Faculty Changes"}
      </Button>
    </form>
  );
}
