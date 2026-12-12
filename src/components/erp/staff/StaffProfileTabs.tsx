"use client";

import type { EmploymentStatus, EmploymentType, StaffType } from "@prisma/client";
import { StaffForm } from "@/components/erp/staff/StaffForm";
import { DocumentVault, type DocumentSummaryItem } from "@/components/erp/DocumentVault";
import { PrivateAvatar } from "@/components/erp/PrivateAvatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";

export interface StaffProfileViewData {
  id: string;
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
  branchLabel: string;
  employmentType: EmploymentType;
  status: EmploymentStatus;
  photoDocumentId: string | null;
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

interface StaffProfileTabsProps {
  staff: StaffProfileViewData;
  branches: { id: string; code: string; name: string }[];
  canEdit: boolean;
  canViewDocs: boolean;
  canUploadDocs: boolean;
  canArchiveDocs: boolean;
}

export function StaffProfileTabs({
  staff,
  branches,
  canEdit,
  canViewDocs,
  canUploadDocs,
  canArchiveDocs,
}: StaffProfileTabsProps) {
  return (
    <div className="space-y-6">
      <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <PrivateAvatar
            name={staff.fullName}
            photoDocumentId={staff.photoDocumentId}
            sizeClass="h-16 w-16 text-lg"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold text-navy-900">
                {staff.fullName}
              </h1>
              <Badge variant="royal">{staff.status}</Badge>
              <Badge variant="navyOutline">{staff.staffType}</Badge>
            </div>
            <p className="text-sm text-slate-600 mt-1">
              {staff.designation} ({staff.department}) • ID:{" "}
              <strong className="text-navy-900 tabular-nums">
                {staff.employeeCode}
              </strong>{" "}
              • {staff.branchLabel}
            </p>
          </div>
        </div>
        <div className="text-xs text-slate-500 tabular-nums">
          <div>Joined: {staff.joiningDate}</div>
          <div>Type: {staff.employmentType.replace(/_/g, " ")}</div>
        </div>
      </div>

      <Tabs defaultValue="profile" className="w-full">
        <TabsList className="flex flex-wrap h-auto justify-start gap-1 bg-slate-100 p-1.5">
          <TabsTrigger value="profile">Profile &amp; Employment</TabsTrigger>
          {canViewDocs && <TabsTrigger value="documents">Documents</TabsTrigger>}
          <TabsTrigger value="activity">Activity History</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          {canEdit ? (
            <StaffForm
              mode="edit"
              branches={branches}
              initialData={{
                staffId: staff.id,
                employeeCode: staff.employeeCode,
                fullName: staff.fullName,
                email: staff.email,
                phone: staff.phone,
                alternatePhone: staff.alternatePhone,
                address: staff.address,
                staffType: staff.staffType,
                department: staff.department,
                designation: staff.designation,
                joiningDate: staff.joiningDate,
                branchId: staff.branchId,
                employmentType: staff.employmentType,
                status: staff.status,
              }}
            />
          ) : (
            <div className="rounded-md border border-slate-200 bg-white p-6 shadow-sm grid gap-4 sm:grid-cols-2 text-sm">
              <div>
                <div className="text-xs text-slate-500">Email</div>
                <div className="font-medium text-navy-900">{staff.email}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Phone</div>
                <div className="font-medium text-navy-900">{staff.phone || "—"}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Department</div>
                <div className="font-medium text-navy-900">{staff.department}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Designation</div>
                <div className="font-medium text-navy-900">{staff.designation}</div>
              </div>
            </div>
          )}
        </TabsContent>

        {canViewDocs && (
          <TabsContent value="documents">
            <DocumentVault
              ownerType="STAFF"
              ownerId={staff.id}
              documents={staff.documents}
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
            {staff.statusHistory.length === 0 ? (
              <p className="text-sm text-slate-500">
                No employment status changes recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs sm:text-sm">
                {staff.statusHistory.map((h) => (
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
            {staff.auditLogs.length === 0 ? (
              <p className="text-sm text-slate-500">No activity logged yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {staff.auditLogs.map((log) => (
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
