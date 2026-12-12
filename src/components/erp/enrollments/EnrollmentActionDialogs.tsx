"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRightLeft, Ban, Loader2 } from "lucide-react";
import {
  transferStudentBatchAction,
  withdrawStudentFromBatchAction,
  type Stage4BActionState,
} from "@/app/erp/enrollments/actions";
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

export interface TransferEligibleBatch {
  id: string;
  code: string;
  name: string;
  shift: string;
  maxCapacity: number;
  activeStudentCount: number;
  branchCode: string;
  branchName: string;
  courseCode: string;
  courseTitle: string;
  academicYearCode: string;
}

interface EnrollmentActionDialogsProps {
  studentId: string;
  studentName: string;
  admissionNumber: string;
  academicStatus: string;
  currentBatch: {
    id: string;
    code: string;
    name: string;
    shift: string;
    activeCount?: number;
    maxCapacity?: number;
  } | null;
  currentCourseLabel: string | null;
  currentEffectiveFrom: string | null;
  hasActiveEnrollmentRow: boolean;
  isWithdrawn: boolean;
  eligibleBatches: TransferEligibleBatch[];
  canManage: boolean;
}

const INITIAL_STATE: Stage4BActionState = { ok: false };

export function EnrollmentActionDialogs({
  studentId,
  studentName,
  admissionNumber,
  academicStatus,
  currentBatch,
  currentCourseLabel,
  currentEffectiveFrom,
  hasActiveEnrollmentRow,
  isWithdrawn,
  eligibleBatches,
  canManage,
}: EnrollmentActionDialogsProps) {
  const router = useRouter();
  const [transferOpen, setTransferOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);

  const [transferState, transferAction, isTransferring] = useActionState(
    transferStudentBatchAction,
    INITIAL_STATE
  );
  const [withdrawState, withdrawAction, isWithdrawing] = useActionState(
    withdrawStudentFromBatchAction,
    INITIAL_STATE
  );

  const destinationBatches = eligibleBatches.filter(
    (b) => b.id !== currentBatch?.id
  );
  const [destinationBatchId, setDestinationBatchId] = useState<string>(
    destinationBatches.find((b) => b.activeStudentCount < b.maxCapacity)?.id ??
      destinationBatches[0]?.id ??
      ""
  );
  const todayIso = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    if (
      destinationBatchId &&
      !destinationBatches.some((b) => b.id === destinationBatchId)
    ) {
      setDestinationBatchId(
        destinationBatches.find((b) => b.activeStudentCount < b.maxCapacity)
          ?.id ??
          destinationBatches[0]?.id ??
          ""
      );
    }
  }, [destinationBatches, destinationBatchId]);

  useEffect(() => {
    if (transferState.ok) {
      setTransferOpen(false);
      router.refresh();
    }
  }, [transferState.ok, router]);

  useEffect(() => {
    if (withdrawState.ok) {
      setWithdrawOpen(false);
      router.refresh();
    }
  }, [withdrawState.ok, router]);

  if (!canManage) {
    return null;
  }

  const canTransfer = academicStatus === "ACTIVE" && currentBatch !== null;
  const canWithdraw =
    !isWithdrawn && (currentBatch !== null || hasActiveEnrollmentRow);

  const selectedDest = destinationBatches.find(
    (b) => b.id === destinationBatchId
  );
  const destFull =
    selectedDest !== undefined &&
    selectedDest.activeStudentCount >= selectedDest.maxCapacity;

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!canTransfer}
        onClick={() => setTransferOpen(true)}
      >
        <ArrowRightLeft className="h-4 w-4" />
        Transfer Batch
      </Button>

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800 disabled:border-slate-200 disabled:text-slate-400"
        disabled={!canWithdraw}
        onClick={() => setWithdrawOpen(true)}
      >
        <Ban className="h-4 w-4" />
        Withdraw Enrollment
      </Button>

      {/* Batch Transfer Confirmation Dialog */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Controlled Batch Transfer</DialogTitle>
            <DialogDescription>
              Preserve the current enrollment record as TRANSFERRED and allocate{" "}
              {studentName} ({admissionNumber}) to an eligible destination batch.
            </DialogDescription>
          </DialogHeader>

          <form action={transferAction} className="space-y-4">
            <input type="hidden" name="studentId" value={studentId} />

            {currentBatch && (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1 text-slate-700">
                <p>
                  Current Batch:{" "}
                  <strong className="text-navy-900">
                    {currentBatch.code} — {currentBatch.name} ({currentBatch.shift})
                  </strong>
                </p>
                {currentCourseLabel && (
                  <p>
                    Current Course:{" "}
                    <strong className="text-navy-900">{currentCourseLabel}</strong>
                  </p>
                )}
                <p className="text-slate-500">
                  Transferring closes the active row with status{" "}
                  <strong>TRANSFERRED</strong> and opens a new active enrollment row.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="transfer-dest-batch">Destination Batch *</Label>
              <select
                id="transfer-dest-batch"
                name="destinationBatchId"
                required
                value={destinationBatchId}
                onChange={(e) => setDestinationBatchId(e.target.value)}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
              >
                <option value="">Select destination batch...</option>
                {destinationBatches.map((b) => {
                  const avail = Math.max(0, b.maxCapacity - b.activeStudentCount);
                  return (
                    <option key={b.id} value={b.id}>
                      [{b.branchCode}] {b.code} — {b.name} ({b.courseCode} ·{" "}
                      {b.academicYearCode} · {b.activeStudentCount}/{b.maxCapacity} ·{" "}
                      {avail > 0 ? `${avail} open` : "FULL"})
                    </option>
                  );
                })}
              </select>
              {destFull && (
                <p className="text-xs text-red-600">
                  Destination batch is currently at full seat capacity.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="transfer-effective-date">Effective Date *</Label>
              <Input
                id="transfer-effective-date"
                name="effectiveDate"
                type="date"
                required
                min={currentEffectiveFrom ?? undefined}
                defaultValue={todayIso}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="transfer-reason">Transfer Reason *</Label>
              <Input
                id="transfer-reason"
                name="reason"
                required
                minLength={3}
                maxLength={250}
                placeholder="e.g., Shift timing adjustment requested by guardian"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="transfer-notes">Additional Notes (Optional)</Label>
              <Input
                id="transfer-notes"
                name="notes"
                maxLength={300}
                placeholder="Optional handover remarks..."
              />
            </div>

            {transferState.message && !transferState.ok && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900 flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <span>{transferState.message}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={isTransferring}
                onClick={() => setTransferOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="accent"
                disabled={isTransferring || !destinationBatchId || destFull}
              >
                {isTransferring && <Loader2 className="h-4 w-4 animate-spin" />}
                Confirm Transfer
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Controlled Withdrawal Confirmation Dialog */}
      <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Batch Withdrawal</DialogTitle>
            <DialogDescription>
              Withdraw {studentName} ({admissionNumber}) from their current batch
              enrollment while preserving complete historical records.
            </DialogDescription>
          </DialogHeader>

          <form action={withdrawAction} className="space-y-4">
            <input type="hidden" name="studentId" value={studentId} />

            <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900 space-y-1">
              <p className="font-semibold">Impact of Withdrawal:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>
                  Releases the occupied seat in{" "}
                  <strong>{currentBatch?.code ?? "the current batch"}</strong>.
                </li>
                <li>
                  Closes the active history record as <strong>WITHDRAWN</strong> with the
                  effective date and reason below.
                </li>
                <li>Preserves the student admission record and past enrollment history.</li>
              </ul>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="withdraw-effective-date">
                Withdrawal Effective Date *
              </Label>
              <Input
                id="withdraw-effective-date"
                name="effectiveDate"
                type="date"
                required
                min={currentEffectiveFrom ?? undefined}
                defaultValue={todayIso}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="withdraw-reason">Withdrawal Reason *</Label>
              <textarea
                id="withdraw-reason"
                name="reason"
                required
                minLength={3}
                maxLength={250}
                rows={3}
                placeholder="State reason for batch withdrawal (minimum 3 characters)..."
                className="flex w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-royal-600"
              />
            </div>

            {withdrawState.message && !withdrawState.ok && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900 flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <span>{withdrawState.message}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={isWithdrawing}
                onClick={() => setWithdrawOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-red-600 text-white hover:bg-red-700"
                disabled={isWithdrawing}
              >
                {isWithdrawing && <Loader2 className="h-4 w-4 animate-spin" />}
                Confirm Withdrawal
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
