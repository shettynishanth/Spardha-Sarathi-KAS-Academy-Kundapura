"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Search,
  UserPlus,
} from "lucide-react";
import { registerExamStudentAction } from "@/app/erp/exams/actions";
import type { EligibleExamStudentDto } from "@/lib/services/examination-registration";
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

interface StudentRegistrationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  examinationId: string;
  examCode: string;
  onRegistered: (message: string) => void;
}

export function StudentRegistrationDialog({
  open,
  onOpenChange,
  examinationId,
  examCode,
  onRegistered,
}: StudentRegistrationDialogProps) {
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [closedReason, setClosedReason] = useState<string | null>(null);
  const [students, setStudents] = useState<EligibleExamStudentDto[]>([]);
  const [actionFeedback, setActionFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [submittingStudentId, setSubmittingStudentId] = useState<string | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  const fetchEligible = useCallback(
    async (query: string) => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const params = new URLSearchParams({ mode: "eligible" });
        if (query.trim()) params.set("search", query.trim());

        const res = await fetch(
          `/api/erp/exams/${examinationId}/registrations?${params.toString()}`,
          { method: "GET", cache: "no-store" }
        );
        const json = await res.json();
        if (!res.ok || !json?.ok) {
          setLoadError(
            json?.error?.message ?? "Failed to search eligible students."
          );
          setStudents([]);
          return;
        }
        setClosedReason(json.data?.closedReason ?? null);
        setStudents(json.data?.students ?? []);
      } catch {
        setLoadError("Network error while searching eligible students.");
      } finally {
        setIsLoading(false);
      }
    },
    [examinationId]
  );

  useEffect(() => {
    if (!open) return;
    setSearch("");
    setActionFeedback(null);
    void fetchEligible("");
  }, [open, fetchEligible]);

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void fetchEligible(search);
  };

  const handleRegisterStudent = (student: EligibleExamStudentDto) => {
    setActionFeedback(null);
    setSubmittingStudentId(student.studentId);
    startTransition(async () => {
      const res = await registerExamStudentAction(
        examinationId,
        student.studentId
      );
      setSubmittingStudentId(null);
      if (!res.ok) {
        setActionFeedback({
          ok: false,
          message: res.message ?? "Failed to register student.",
        });
        return;
      }
      const msg =
        res.message ??
        `${student.fullName} (${student.admissionNumber}) registered.`;
      setActionFeedback({ ok: true, message: msg });
      setStudents((prev) =>
        prev.filter((item) => item.studentId !== student.studentId)
      );
      onRegistered(msg);
    });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Register Student for {examCode}</DialogTitle>
          <DialogDescription>
            Search active students holding date-effective enrolment matching this
            examination&apos;s branch, academic year, course, and batch scope.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSearchSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              aria-label="Search eligible students"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by student name, admission #, or roll #..."
              className="pl-9"
              disabled={isLoading || isPending}
            />
          </div>
          <Button type="submit" variant="outline" disabled={isLoading || isPending}>
            Search
          </Button>
        </form>

        {actionFeedback && (
          <div
            role={actionFeedback.ok ? "status" : "alert"}
            className={
              actionFeedback.ok
                ? "rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex items-start gap-2"
                : "rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-900 flex items-start gap-2"
            }
          >
            {actionFeedback.ok ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
            )}
            <span>{actionFeedback.message}</span>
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
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void fetchEligible(search)}
            >
              Retry
            </Button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto min-h-[220px] max-h-[380px] rounded-md border border-slate-200 divide-y divide-slate-100">
          {isLoading ? (
            <div className="p-8 text-center">
              <Loader2 className="mx-auto h-5 w-5 animate-spin text-royal-600" />
              <p className="mt-2 text-xs text-slate-500">
                Checking student eligibility...
              </p>
            </div>
          ) : students.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {closedReason
                ? "Registrations are currently closed for this examination."
                : "No unregistered eligible students match your search."}
            </div>
          ) : (
            students.map((stu) => {
              const rowSubmitting =
                isPending && submittingStudentId === stu.studentId;
              return (
                <div
                  key={stu.studentId}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-navy-900">
                        {stu.fullName}
                      </span>
                      <Badge
                        variant={
                          stu.registrationMode === "REACTIVATE"
                            ? "gold"
                            : "royal"
                        }
                      >
                        {stu.registrationMode === "REACTIVATE"
                          ? "Eligible — Previously Cancelled"
                          : "Eligible — New"}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Adm: <strong>{stu.admissionNumber}</strong>
                      {stu.rollNumber ? ` • Roll: ${stu.rollNumber}` : ""}
                      {stu.batch ? ` • Batch: ${stu.batch.code}` : ""}
                    </p>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    disabled={isPending}
                    onClick={() => handleRegisterStudent(stu)}
                  >
                    {rowSubmitting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Processing...
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-3.5 w-3.5" />
                        {stu.registrationMode === "REACTIVATE"
                          ? "Reactivate"
                          : "Register"}
                      </>
                    )}
                  </Button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => onOpenChange(false)}
          >
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
