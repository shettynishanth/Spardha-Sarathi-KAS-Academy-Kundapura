"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Loader2,
  Search,
  Users,
} from "lucide-react";
import { bulkRegisterExamStudentsAction } from "@/app/erp/exams/actions";
import type {
  BulkRegistrationSummary,
  EligibleExamStudentDto,
} from "@/lib/services/examination-registration";
import { MAX_BULK_EXAM_REGISTRATIONS } from "@/lib/validations/stage4d";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface BulkRegistrationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  examinationId: string;
  examCode: string;
  onCompleted: (summary: BulkRegistrationSummary) => void;
}

export function BulkRegistrationDialog({
  open,
  onOpenChange,
  examinationId,
  examCode,
  onCompleted,
}: BulkRegistrationDialogProps) {
  const [search, setSearch] = useState("");
  const [batchFilter, setBatchFilter] = useState("ALL");
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [closedReason, setClosedReason] = useState<string | null>(null);
  const [students, setStudents] = useState<EligibleExamStudentDto[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmStep, setConfirmStep] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resultSummary, setResultSummary] =
    useState<BulkRegistrationSummary | null>(null);
  const [isPending, startTransition] = useTransition();

  const fetchEligible = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(
        `/api/erp/exams/${examinationId}/registrations?mode=eligible`,
        { method: "GET", cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok || !json?.ok) {
        setLoadError(
          json?.error?.message ?? "Failed to load eligible students."
        );
        setStudents([]);
        return;
      }
      setClosedReason(json.data?.closedReason ?? null);
      setStudents(json.data?.students ?? []);
    } catch {
      setLoadError("Network error while loading eligible students.");
    } finally {
      setIsLoading(false);
    }
  }, [examinationId]);

  useEffect(() => {
    if (!open) return;
    setSearch("");
    setBatchFilter("ALL");
    setSelectedIds([]);
    setConfirmStep(false);
    setErrorMessage(null);
    setResultSummary(null);
    void fetchEligible();
  }, [open, fetchEligible]);

  const batchOptions = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const s of students) {
      if (s.batch && !map.has(s.batch.id)) {
        map.set(s.batch.id, s.batch);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (batchFilter !== "ALL" && s.batch?.id !== batchFilter) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.admissionNumber.toLowerCase().includes(q) ||
        (s.rollNumber?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [students, batchFilter, search]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const selectionCounts = useMemo(() => {
    let createCount = 0;
    let reactivateCount = 0;
    for (const s of students) {
      if (!selectedSet.has(s.studentId)) continue;
      if (s.registrationMode === "REACTIVATE") reactivateCount += 1;
      else createCount += 1;
    }
    return {
      total: selectedIds.length,
      createCount,
      reactivateCount,
    };
  }, [students, selectedSet, selectedIds.length]);

  const toggleStudent = (studentId: string) => {
    setErrorMessage(null);
    setConfirmStep(false);
    setSelectedIds((prev) => {
      if (prev.includes(studentId)) {
        return prev.filter((id) => id !== studentId);
      }
      if (prev.length >= MAX_BULK_EXAM_REGISTRATIONS) {
        setErrorMessage(
          `Maximum bulk selection is ${MAX_BULK_EXAM_REGISTRATIONS} students per batch.`
        );
        return prev;
      }
      return [...prev, studentId];
    });
  };

  const handleSelectAllFiltered = () => {
    setErrorMessage(null);
    setConfirmStep(false);
    const merged = new Set(selectedIds);
    let capped = false;
    for (const s of filteredStudents) {
      if (merged.size >= MAX_BULK_EXAM_REGISTRATIONS) {
        capped = true;
        break;
      }
      merged.add(s.studentId);
    }
    if (capped) {
      setErrorMessage(
        `Selection capped at ${MAX_BULK_EXAM_REGISTRATIONS} students per bulk request.`
      );
    }
    setSelectedIds(Array.from(merged));
  };

  const handleDeselectAll = () => {
    setErrorMessage(null);
    setConfirmStep(false);
    setSelectedIds([]);
  };

  const handleConfirmExecute = () => {
    if (selectedIds.length === 0) return;
    setErrorMessage(null);
    startTransition(async () => {
      const res = await bulkRegisterExamStudentsAction(
        examinationId,
        selectedIds
      );
      if (!res.ok) {
        setConfirmStep(false);
        setErrorMessage(res.message ?? "Bulk registration failed.");
        return;
      }
      const summary: BulkRegistrationSummary = res.summary ?? {
        examinationId,
        examinationCode: examCode,
        requestedCount: selectedIds.length,
        eligibleCount: selectedIds.length,
        registeredCount: selectionCounts.createCount,
        reactivatedCount: selectionCounts.reactivateCount,
        alreadyRegisteredCount: 0,
        ineligibleCount: 0,
      };
      setResultSummary(summary);
      setConfirmStep(false);
      setSelectedIds([]);
      onCompleted(summary);
      void fetchEligible();
    });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Bulk Student Registration — {examCode}</DialogTitle>
          <DialogDescription>
            Select up to {MAX_BULK_EXAM_REGISTRATIONS} eligible students to register
            together in one atomic transaction.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 flex items-start gap-2">
          <Info className="h-4 w-4 text-royal-600 shrink-0 mt-0.5" />
          <span>
            <strong>Atomic Rollback Protection:</strong> Every selected student is
            validated inside one database transaction. If any selected student is
            ineligible or blocked from reactivation, zero registrations are modified.
          </span>
        </div>

        {resultSummary && (
          <div
            role="status"
            className="rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950 space-y-1.5"
          >
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>Bulk Registration Completed</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 tabular-nums">
              <div>
                Registered: <strong>{resultSummary.registeredCount}</strong>
              </div>
              <div>
                Reactivated: <strong>{resultSummary.reactivatedCount}</strong>
              </div>
              <div>
                Already Registered:{" "}
                <strong>{resultSummary.alreadyRegisteredCount}</strong>
              </div>
              <div>
                Ineligible: <strong>{resultSummary.ineligibleCount}</strong>
              </div>
            </div>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900 flex items-start gap-2"
          >
            <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {closedReason && (
          <div
            role="status"
            className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2"
          >
            <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <span>{closedReason}</span>
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900 flex items-center justify-between gap-2"
          >
            <span>{loadError}</span>
            <Button type="button" size="sm" variant="outline" onClick={fetchEligible}>
              Retry
            </Button>
          </div>
        )}

        {/* Filters & Selection Actions */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              aria-label="Filter eligible students"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter loaded eligible students..."
              className="pl-9"
              disabled={isLoading || isPending}
            />
          </div>

          {batchOptions.length > 0 && (
            <select
              aria-label="Filter eligible students by batch"
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              disabled={isLoading || isPending}
              className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="ALL">All Batches</option>
              {batchOptions.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-slate-700 tabular-nums">
            <strong>{selectionCounts.total}</strong> / {MAX_BULK_EXAM_REGISTRATIONS}{" "}
            selected ({selectionCounts.createCount} new,{" "}
            {selectionCounts.reactivateCount} reactivate) •{" "}
            {filteredStudents.length} eligible shown
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isLoading || isPending || filteredStudents.length === 0}
              onClick={handleSelectAllFiltered}
            >
              Select All Eligible
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isPending || selectedIds.length === 0}
              onClick={handleDeselectAll}
            >
              Deselect All
            </Button>
          </div>
        </div>

        {/* Eligible Checklist */}
        <div className="flex-1 overflow-y-auto min-h-[200px] max-h-[320px] rounded-md border border-slate-200 divide-y divide-slate-100">
          {isLoading ? (
            <div className="p-8 text-center">
              <Loader2 className="mx-auto h-5 w-5 animate-spin text-royal-600" />
              <p className="mt-2 text-xs text-slate-500">
                Loading eligible students...
              </p>
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {closedReason
                ? "Bulk registration is disabled while registration is closed."
                : "No eligible unregistered students available."}
            </div>
          ) : (
            filteredStudents.map((stu) => {
              const checked = selectedSet.has(stu.studentId);
              return (
                <label
                  key={stu.studentId}
                  className="flex items-center justify-between gap-3 p-3 hover:bg-slate-50 cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isPending}
                      onChange={() => toggleStudent(stu.studentId)}
                      className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-royal-600"
                    />
                    <div>
                      <div className="text-sm font-semibold text-navy-900">
                        {stu.fullName}
                      </div>
                      <div className="text-xs text-slate-600 tabular-nums">
                        {stu.admissionNumber}
                        {stu.rollNumber ? ` • Roll ${stu.rollNumber}` : ""}
                        {stu.batch ? ` • ${stu.batch.code}` : ""}
                      </div>
                    </div>
                  </div>

                  <Badge
                    variant={
                      stu.registrationMode === "REACTIVATE" ? "gold" : "royal"
                    }
                  >
                    {stu.registrationMode === "REACTIVATE" ? "Reactivate" : "New"}
                  </Badge>
                </label>
              );
            })
          )}
        </div>

        {/* Confirmation Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          {confirmStep ? (
            <>
              <span className="text-xs font-semibold text-navy-900">
                Confirm registering {selectionCounts.total} student(s) for{" "}
                {examCode}?
              </span>
              <div className="flex items-center gap-2 justify-end">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => setConfirmStep(false)}
                >
                  Back
                </Button>
                <Button
                  type="button"
                  variant="accent"
                  disabled={isPending || selectionCounts.total === 0}
                  onClick={handleConfirmExecute}
                >
                  {isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Executing Bulk Registration...
                    </>
                  ) : (
                    <>
                      <Users className="h-4 w-4" />
                      Confirm Bulk Register ({selectionCounts.total})
                    </>
                  )}
                </Button>
              </div>
            </>
          ) : (
            <>
              <span className="text-xs text-slate-500">
                Select students and review before confirming atomic submission.
              </span>
              <div className="flex items-center gap-2 justify-end">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => onOpenChange(false)}
                >
                  Close
                </Button>
                <Button
                  type="button"
                  variant="default"
                  disabled={
                    isPending ||
                    isLoading ||
                    Boolean(closedReason) ||
                    selectionCounts.total === 0
                  }
                  onClick={() => setConfirmStep(true)}
                >
                  Review &amp; Register ({selectionCounts.total})
                </Button>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
