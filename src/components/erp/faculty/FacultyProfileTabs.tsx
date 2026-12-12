"use client";

import { useActionState } from "react";
import type { EmploymentStatus, EmploymentType } from "@prisma/client";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { assignFacultyBatchAction } from "@/app/erp/faculty/actions";
import type { Stage3ActionState } from "@/app/erp/students/actions";
import { FacultyForm } from "@/components/erp/faculty/FacultyForm";
import { DocumentVault, type DocumentSummaryItem } from "@/components/erp/DocumentVault";
import { PrivateAvatar } from "@/components/erp/PrivateAvatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface FacultyProfileViewData {
  id: string;
  staffId: string;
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
  subjects: string[];
  experienceYears: number;
  joiningDate: string;
  branchId: string;
  branchLabel: string;
  employmentType: EmploymentType;
  status: EmploymentStatus;
  bioPublic: string;
  isFeaturedPublic: boolean;
  photoDocumentId: string | null;
  assignedBranches: { id: string; code: string; name: string; isPrimary: boolean }[];
  assignedBatches: { id: string; code: string; name: string; subject: string | null }[];
  documents: DocumentSummaryItem[];
  statusHistory: {
    id: string;
    previousStatus: EmploymentStatus;
    newStatus: EmploymentStatus;
    reason: string | null;
    changedByLabel: string;
    changedAt: string;
  }[];
  auditLogs: {
    id: string;
    action: string;
    actorEmail: string | null;
    createdAt: string;
  }[];
}

interface FacultyProfileTabsProps {
  faculty: FacultyProfileViewData;
  branches: { id: string; code: string; name: string }[];
  availableBatches: { id: string; code: string; name: string }[];
  canEdit: boolean;
  canViewDocs: boolean;
  canUploadDocs: boolean;
  canArchiveDocs: boolean;
}

const INITIAL_STATE: Stage3ActionState = { ok: false };

export function FacultyProfileTabs({
  faculty,
  branches,
  availableBatches,
  canEdit,
  canViewDocs,
  canUploadDocs,
  canArchiveDocs,
}: FacultyProfileTabsProps) {
  const [batchState, batchAction, batchPending] = useActionState(
    assignFacultyBatchAction,
    INITIAL_STATE
  );

  return (
    <div className="space-y-6">
      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <PrivateAvatar
            name={faculty.fullName}
            photoDocumentId={faculty.photoDocumentId}
            sizeClass="h-16 w-16 text-lg"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold text-navy-900">
                {faculty.fullName}
              </h1>
              <Badge variant="royal">{faculty.status}</Badge>
            </div>
            <p className="text-sm text-slate-600 mt-1">
              {faculty.designation} • ID:{" "}
              <strong className="text-navy-900 tabular-nums">
                {faculty.employeeCode}
              </strong>{" "}
              • {faculty.branchLabel}
            </p>
          </div>
        </div>
        <div className="text-xs text-slate-500 tabular-nums">
          <div>Joined: {faculty.joiningDate}</div>
          <div>Experience: {faculty.experienceYears} years</div>
        </div>
      </div>

      <Tabs defaultValue="profile" className="w-full">
        <TabsList className="flex flex-wrap h-auto justify-start gap-1 bg-slate-100 p-1.5">
          <TabsTrigger value="profile">Profile &amp; Edit</TabsTrigger>
          <TabsTrigger value="assignments">Branches &amp; Batches</TabsTrigger>
          {canViewDocs && <TabsTrigger value="documents">Documents</TabsTrigger>}
          <TabsTrigger value="activity">Activity History</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="space-y-6">
          {canEdit ? (
            <FacultyForm
              mode="edit"
              branches={branches}
              initialData={{
                facultyId: faculty.id,
                employeeCode: faculty.employeeCode,
                fullName: faculty.fullName,
                email: faculty.email,
                phone: faculty.phone,
                alternatePhone: faculty.alternatePhone,
                address: faculty.address,
                designation: faculty.designation,
                department: faculty.department,
                qualifications: faculty.qualifications,
                specialization: faculty.specialization,
                subjectsCsv: faculty.subjects.join(", "),
                experienceYears: faculty.experienceYears,
                joiningDate: faculty.joiningDate,
                branchId: faculty.branchId,
                employmentType: faculty.employmentType,
                status: faculty.status,
                bioPublic: faculty.bioPublic,
                isFeaturedPublic: faculty.isFeaturedPublic,
              }}
            />
          ) : (
            <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm grid gap-4 sm:grid-cols-2 text-sm">
              <div>
                <div className="text-xs text-slate-500">Qualifications</div>
                <div className="font-semibold text-navy-900">
                  {faculty.qualifications || "—"}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Specialization</div>
                <div className="font-semibold text-navy-900">
                  {faculty.specialization || "—"}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Subjects</div>
                <div className="font-medium text-navy-900">
                  {faculty.subjects.join(", ") || "—"}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Email</div>
                <div className="font-medium text-navy-900">{faculty.email}</div>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="assignments" className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-3">
              <h2 className="font-display text-base font-bold text-navy-900">
                Assigned Branches
              </h2>
              {faculty.assignedBranches.length === 0 ? (
                <p className="text-sm text-slate-500">No branches assigned yet.</p>
              ) : (
                <div className="space-y-2 text-sm">
                  {faculty.assignedBranches.map((br) => (
                    <div
                      key={br.id}
                      className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50 p-3"
                    >
                      <span className="font-medium text-navy-900">
                        {br.code} — {br.name}
                      </span>
                      {br.isPrimary && <Badge variant="saffron">Primary</Badge>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-4">
              <h2 className="font-display text-base font-bold text-navy-900">
                Assigned Batches ({faculty.assignedBatches.length})
              </h2>
              {faculty.assignedBatches.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No batches assigned yet.
                </p>
              ) : (
                <div className="space-y-2 text-sm">
                  {faculty.assignedBatches.map((bt) => (
                    <div
                      key={bt.id}
                      className="rounded-md border border-slate-100 bg-slate-50 p-3 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-semibold text-navy-900">
                          {bt.code} — {bt.name}
                        </div>
                        {bt.subject && (
                          <div className="text-xs text-slate-500">
                            Subject: {bt.subject}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {canEdit && availableBatches.length > 0 && (
                <form
                  action={batchAction}
                  className="pt-4 border-t border-slate-200 space-y-3"
                >
                  {batchState.message && (
                    <div
                      className={`rounded-md border p-2.5 text-xs flex items-center gap-2 ${
                        batchState.ok
                          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                          : "border-red-200 bg-red-50 text-red-900"
                      }`}
                    >
                      {batchState.ok ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-red-600" />
                      )}
                      <span>{batchState.message}</span>
                    </div>
                  )}
                  <input type="hidden" name="facultyId" value={faculty.id} />
                  <div className="space-y-1">
                    <Label htmlFor="assign-batch">Assign to Batch</Label>
                    <select
                      id="assign-batch"
                      name="batchId"
                      className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
                    >
                      {availableBatches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.code} — {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="assign-subject">Subject Label</Label>
                    <Input
                      id="assign-subject"
                      name="subject"
                      placeholder="e.g. Indian Polity"
                    />
                  </div>
                  <Button type="submit" size="sm" disabled={batchPending}>
                    {batchPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Assign Batch
                  </Button>
                </form>
              )}
            </div>
          </div>
        </TabsContent>

        {canViewDocs && (
          <TabsContent value="documents">
            <DocumentVault
              ownerType="FACULTY"
              ownerId={faculty.id}
              documents={faculty.documents}
              canUpload={canUploadDocs}
              canArchive={canArchiveDocs}
            />
          </TabsContent>
        )}

        <TabsContent value="activity" className="space-y-6">
          <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-3">
            <h2 className="font-display text-base font-bold text-navy-900">
              Employment Status History
            </h2>
            {faculty.statusHistory.length === 0 ? (
              <p className="text-sm text-slate-500">
                No employment status changes recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs sm:text-sm">
                {faculty.statusHistory.map((h) => (
                  <div key={h.id} className="py-2.5 flex justify-between gap-2">
                    <span>
                      <strong>
                        {h.previousStatus} → {h.newStatus}
                      </strong>{" "}
                      {h.reason ? `• ${h.reason}` : ""} ({h.changedByLabel})
                    </span>
                    <span className="text-slate-400 tabular-nums">{h.changedAt}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm space-y-3">
            <h2 className="font-display text-base font-bold text-navy-900">
              Audit History
            </h2>
            {faculty.auditLogs.length === 0 ? (
              <p className="text-sm text-slate-500">No activity logged yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {faculty.auditLogs.map((log) => (
                  <div key={log.id} className="py-2.5 flex justify-between gap-2">
                    <span>
                      <strong>{log.action}</strong> by {log.actorEmail ?? "System"}
                    </span>
                    <span className="text-slate-400 tabular-nums">{log.createdAt}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
