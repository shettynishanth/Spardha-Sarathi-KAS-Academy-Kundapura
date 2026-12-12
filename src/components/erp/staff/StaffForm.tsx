"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import type { EmploymentStatus, EmploymentType, StaffType } from "@prisma/client";
import {
  registerStaffAction,
  updateStaffAction,
} from "@/app/erp/staff/actions";
import type { Stage3ActionState } from "@/app/erp/students/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface StaffFormProps {
  mode: "create" | "edit";
  branches: { id: string; code: string; name: string }[];
  initialData?: {
    staffId: string;
    employeeCode: string;
    fullName: string;
    email: string;
    phone: string;
    alternatePhone: string;
    address: string;
    staffType: StaffType;
    department: string;
    designation: string;
    joiningDate: string;
    branchId: string;
    employmentType: EmploymentType;
    status: EmploymentStatus;
  };
}

const INITIAL_STATE: Stage3ActionState = { ok: false };

export function StaffForm({ mode, branches, initialData }: StaffFormProps) {
  const router = useRouter();
  const actionFn = mode === "create" ? registerStaffAction : updateStaffAction;
  const [state, action, isPending] = useActionState(actionFn, INITIAL_STATE);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [idDocFile, setIdDocFile] = useState<File | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  const hasBranches = branches.length > 0;

  useEffect(() => {
    if (!state.ok) return;
    if (mode === "create" && state.createdId) {
      const staffId = state.createdId;
      const uploadInitial = async () => {
        let failedCount = 0;
        if (photoFile) {
          const fd = new FormData();
          fd.append("file", photoFile);
          fd.append("ownerType", "STAFF");
          fd.append("ownerId", staffId);
          fd.append("category", "PROFILE_PHOTO");
          fd.append("title", "Staff Photograph");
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
          fd.append("ownerType", "STAFF");
          fd.append("ownerId", staffId);
          fd.append("category", "IDENTITY_PROOF");
          fd.append("title", "Identity Document");
          try {
            const res = await fetch("/api/erp/documents/upload", { method: "POST", body: fd });
            if (!res.ok) failedCount++;
          } catch {
            failedCount++;
          }
        }
        if (failedCount > 0) {
          setUploadNotice(
            `Staff registered, but ${failedCount} document(s) failed to upload. Redirecting to profile Documents tab...`
          );
          setTimeout(() => router.push(`/erp/staff/${staffId}`), 1800);
          return;
        }
        router.push(`/erp/staff/${staffId}`);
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
          <span>Configure at least one active Branch under Settings before saving staff records.</span>
        </div>
      )}

      {mode === "edit" && initialData && (
        <input type="hidden" name="staffId" value={initialData.staffId} />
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
          Staff Profile &amp; Employment Information
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {mode === "create" && (
            <div className="space-y-1">
              <Label htmlFor="stf-emp">Employee ID (Optional)</Label>
              <Input
                id="stf-emp"
                name="employeeCode"
                placeholder="Auto-generated if blank"
              />
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor="stf-name">Full Name *</Label>
            <Input
              id="stf-name"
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
              <Label htmlFor="stf-email">Email *</Label>
              <Input
                id="stf-email"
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
            <Label htmlFor="stf-phone">Mobile Number *</Label>
            <Input
              id="stf-phone"
              name="phone"
              defaultValue={initialData?.phone ?? ""}
              required
            />
            {state.fieldErrors?.phone && (
              <p className="text-xs text-red-600">{state.fieldErrors.phone[0]}</p>
            )}
          </div>

          <div className="space-y-1">
            <Label htmlFor="stf-alt">Alternate Phone</Label>
            <Input
              id="stf-alt"
              name="alternatePhone"
              defaultValue={initialData?.alternatePhone ?? ""}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="stf-branch">Branch *</Label>
            <select
              id="stf-branch"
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
            <Label htmlFor="stf-type">Staff Category *</Label>
            <select
              id="stf-type"
              name="staffType"
              defaultValue={initialData?.staffType ?? "ADMIN"}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="ADMIN">Administration</option>
              <option value="COUNSELOR">Admission Counselor</option>
              <option value="ACCOUNTS">Accounts &amp; Finance</option>
              <option value="MANAGEMENT">Branch Management</option>
              <option value="FACULTY">Faculty</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="stf-dept">Department *</Label>
            <Input
              id="stf-dept"
              name="department"
              defaultValue={initialData?.department ?? "Admissions & Front Desk"}
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="stf-desig">Designation *</Label>
            <Input
              id="stf-desig"
              name="designation"
              defaultValue={initialData?.designation ?? ""}
              placeholder="e.g. Senior Admission Counselor"
              required
            />
          </div>

          {mode === "create" && (
            <div className="space-y-1">
              <Label htmlFor="stf-join">Joining Date *</Label>
              <Input
                id="stf-join"
                name="joiningDate"
                type="date"
                defaultValue={initialData?.joiningDate ?? todayIso}
                required
              />
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor="stf-emptype">Employment Type *</Label>
            <select
              id="stf-emptype"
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
            <Label htmlFor="stf-status">Employment Status *</Label>
            <select
              id="stf-status"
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

          {mode === "edit" && (
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="stf-reason">Status Change Reason (if changing status)</Label>
              <Input
                id="stf-reason"
                name="statusReason"
                placeholder="Optional note recorded in employment status history"
              />
            </div>
          )}

          <div className="space-y-1 sm:col-span-2 lg:col-span-3">
            <Label htmlFor="stf-address">Address</Label>
            <Input
              id="stf-address"
              name="address"
              defaultValue={initialData?.address ?? ""}
            />
          </div>
        </div>

        {mode === "create" && (
          <div className="grid gap-4 sm:grid-cols-3 pt-2 border-t border-slate-100">
            <div className="space-y-1">
              <Label htmlFor="stf-pass">Initial ERP Password (Optional)</Label>
              <Input
                id="stf-pass"
                name="initialPassword"
                type="password"
                placeholder="Min 10 characters"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="stf-photo">Photograph (JPG/PNG)</Label>
              <Input
                id="stf-photo"
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="stf-doc">Identity Document (PDF/Img)</Label>
              <Input
                id="stf-doc"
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
        {mode === "create" ? "Register Staff Member" : "Save Staff Changes"}
      </Button>
    </form>
  );
}
