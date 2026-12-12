"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Edit3, Loader2 } from "lucide-react";
import {
  correctAttendanceRecordAction,
  type Stage4CActionState,
} from "@/app/erp/attendance/actions";
import {
  ATTENDANCE_STATUS_VALUES,
  type AttendanceStatusType,
} from "@/lib/validations/stage4c";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface AttendanceCorrectionFormProps {
  recordId: string;
  studentName: string;
  admissionNumber: string;
  attendanceDateStr: string;
  currentStatus: AttendanceStatusType;
  currentRemarks: string | null;
}

const INITIAL_STATE: Stage4CActionState = { ok: false };

export function AttendanceCorrectionForm({
  recordId,
  studentName,
  admissionNumber,
  attendanceDateStr,
  currentStatus,
  currentRemarks,
}: AttendanceCorrectionFormProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<AttendanceStatusType>(currentStatus);
  const [remarks, setRemarks] = useState<string>(currentRemarks ?? "");
  const [reason, setReason] = useState<string>("");

  const [state, action, isPending] = useActionState(
    correctAttendanceRecordAction,
    INITIAL_STATE
  );

  useEffect(() => {
    if (state.ok) {
      setOpen(false);
      setReason("");
      router.refresh();
    }
  }, [state.ok, router]);

  const unchanged =
    status === currentStatus &&
    remarks.trim() === (currentRemarks ?? "").trim();

  return (
    <div className="space-y-3">
      {state.message && state.ok && (
        <div
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex items-start gap-2"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{state.message}</span>
        </div>
      )}

      <Button
        type="button"
        variant="accent"
        size="sm"
        onClick={() => {
          setStatus(currentStatus);
          setRemarks(currentRemarks ?? "");
          setOpen(true);
        }}
      >
        <Edit3 className="h-4 w-4" />
        Correct Attendance Record
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Attendance Correction</DialogTitle>
            <DialogDescription>
              Update attendance for {studentName} ({admissionNumber}) on{" "}
              {attendanceDateStr}. An immutable correction history entry and audit
              log will be recorded.
            </DialogDescription>
          </DialogHeader>

          <form action={action} className="space-y-4">
            <input type="hidden" name="recordId" value={recordId} />

            <div className="space-y-1.5">
              <Label htmlFor="corr-status">Updated Attendance Status *</Label>
              <select
                id="corr-status"
                name="status"
                value={status}
                onChange={(e) => setStatus(e.target.value as AttendanceStatusType)}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
              >
                {ATTENDANCE_STATUS_VALUES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="corr-remarks">Remarks (Optional)</Label>
              <Input
                id="corr-remarks"
                name="remarks"
                maxLength={250}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional note or late arrival detail"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="corr-reason">Correction Reason *</Label>
              <textarea
                id="corr-reason"
                name="reason"
                required
                minLength={3}
                maxLength={300}
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Mandatory audit reason (minimum 3 characters)..."
                className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-royal-600"
              />
            </div>

            {state.message && !state.ok && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900 flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <span>{state.message}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="accent"
                disabled={isPending || unchanged || reason.trim().length < 3}
              >
                {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Confirm Correction
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
