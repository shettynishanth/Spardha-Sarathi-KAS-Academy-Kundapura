"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  UserPlus,
  Users,
} from "lucide-react";
import { reactivateExamRegistrationAction } from "@/app/erp/exams/actions";
import type {
  BulkRegistrationSummary,
  ExamRegistrationDto,
} from "@/lib/services/examination-registration";
import type { ExamResultStatusValue } from "@/lib/validations/stage4d";
import { mergeBatchFilterOptions } from "@/components/erp/exams/exam-phase4-utils";
import { BulkRegistrationDialog } from "@/components/erp/exams/BulkRegistrationDialog";
import { CancelRegistrationDialog } from "@/components/erp/exams/CancelRegistrationDialog";
import { StudentRegistrationDialog } from "@/components/erp/exams/StudentRegistrationDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface InitialRegistrationsPayload {
  items: ExamRegistrationDto[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summary: {
    registeredCount: number;
    cancelledCount: number;
  };
}

interface ExamRegistrationsTabProps {
  examinationId: string;
  examCode: string;
  resultStatus: ExamResultStatusValue;
  canRegisterStudents: boolean;
  isPortalOnlyView: boolean;
  examBatches: Array<{ id: string; code: string; name: string }>;
  initialData: InitialRegistrationsPayload;
}

export function ExamRegistrationsTab({
  examinationId,
  examCode,
  resultStatus,
  canRegisterStudents,
  isPortalOnlyView,
  examBatches,
  initialData,
}: ExamRegistrationsTabProps) {
  const router = useRouter();
  const [data, setData] = useState<InitialRegistrationsPayload>(initialData);
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "REGISTERED" | "CANCELLED">("ALL");
  const [batchFilter, setBatchFilter] = useState<string>("ALL");
  const [page, setPage] = useState(initialData.page);

  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [singleDialogOpen, setSingleDialogOpen] = useState(false);
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<ExamRegistrationDto | null>(
    null
  );
  const [reactivatingId, setReactivatingId] = useState<string | null>(null);
  const [isReactivating, startReactivateTransition] = useTransition();

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const isDraft = resultStatus === "DRAFT";
  const canMutate = canRegisterStudents && !isPortalOnlyView && isDraft;

  const batchOptions = useMemo(
    () =>
      mergeBatchFilterOptions({
        examBatches,
        registrations: data.items,
      }),
    [examBatches, data.items]
  );

  const fetchRoster = useCallback(
    async (params: {
      search: string;
      status: "ALL" | "REGISTERED" | "CANCELLED";
      batchId: string;
      pageNum: number;
    }) => {
      if (isPortalOnlyView) return;
      setIsLoading(true);
      setLoadError(null);
      try {
        const qs = new URLSearchParams({
          page: String(params.pageNum),
          pageSize: String(data.pageSize || 25),
        });
        if (params.search.trim()) qs.set("search", params.search.trim());
        if (params.status !== "ALL") qs.set("status", params.status);
        if (params.batchId !== "ALL") qs.set("batchId", params.batchId);

        const res = await fetch(
          `/api/erp/exams/${examinationId}/registrations?${qs.toString()}`,
          { method: "GET", cache: "no-store" }
        );
        const json = await res.json();
        if (!res.ok || !json?.ok) {
          setLoadError(
            json?.error?.message ?? "Failed to load registered students."
          );
          return;
        }
        setData({
          items: json.data.items,
          totalCount: json.data.totalCount,
          page: json.data.page,
          pageSize: json.data.pageSize,
          totalPages: json.data.totalPages,
          summary: json.data.summary,
        });
      } catch {
        setLoadError("Network error while loading examination registrations.");
      } finally {
        setIsLoading(false);
      }
    },
    [examinationId, data.pageSize, isPortalOnlyView]
  );

  // Strict portal isolation: never expose roster search, filters, counts of others, or management actions
  if (isPortalOnlyView) {
    return (
      <div className="space-y-4">
        <div className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div>
            <h2 className="font-display text-base font-bold text-navy-900">
              Your Examination Registration
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Published registration details scoped strictly to your student/ward profile.
            </p>
          </div>

          {data.items.length === 0 ? (
            <p className="text-sm text-slate-500">
              No active registration found for this examination.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {data.items.map((reg) => (
                <div
                  key={reg.id}
                  className="rounded-md border border-slate-200 bg-slate-50/70 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-navy-900">
                      {reg.student.fullName}
                    </span>
                    <Badge variant="royal">{reg.status}</Badge>
                  </div>
                  <div className="text-xs text-slate-600 space-y-1 tabular-nums">
                    <div>Admission #: {reg.student.admissionNumber}</div>
                    {reg.student.rollNumber && (
                      <div>Roll #: {reg.student.rollNumber}</div>
                    )}
                    {reg.student.batch && (
                      <div>
                        Batch: {reg.student.batch.code} — {reg.student.batch.name}
                      </div>
                    )}
                    <div>
                      Registered On: {reg.registeredAt.slice(0, 10)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setAppliedSearch(searchInput);
    setPage(1);
    void fetchRoster({
      search: searchInput,
      status: statusFilter,
      batchId: batchFilter,
      pageNum: 1,
    });
  };

  const handleStatusChange = (nextStatus: "ALL" | "REGISTERED" | "CANCELLED") => {
    setStatusFilter(nextStatus);
    setPage(1);
    void fetchRoster({
      search: appliedSearch,
      status: nextStatus,
      batchId: batchFilter,
      pageNum: 1,
    });
  };

  const handleBatchChange = (nextBatchId: string) => {
    setBatchFilter(nextBatchId);
    setPage(1);
    void fetchRoster({
      search: appliedSearch,
      status: statusFilter,
      batchId: nextBatchId,
      pageNum: 1,
    });
  };

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    void fetchRoster({
      search: appliedSearch,
      status: statusFilter,
      batchId: batchFilter,
      pageNum: nextPage,
    });
  };

  const handleReactivate = (reg: ExamRegistrationDto) => {
    setFeedback(null);
    setReactivatingId(reg.id);
    startReactivateTransition(async () => {
      const res = await reactivateExamRegistrationAction(examinationId, reg.id);
      setReactivatingId(null);
      if (!res.ok) {
        setFeedback({
          ok: false,
          message: res.message ?? "Unable to reactivate registration.",
        });
        return;
      }
      setFeedback({
        ok: true,
        message:
          res.message ??
          `Registration for ${reg.student.fullName} reactivated.`,
      });
      await fetchRoster({
        search: appliedSearch,
        status: statusFilter,
        batchId: batchFilter,
        pageNum: page,
      });
      router.refresh();
    });
  };

  const refreshCurrentView = async () => {
    await fetchRoster({
      search: appliedSearch,
      status: statusFilter,
      batchId: batchFilter,
      pageNum: page,
    });
    router.refresh();
  };

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Active Registered
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-navy-900 tabular-nums">
            {data.summary.registeredCount}
          </div>
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Cancelled Registrations
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-slate-700 tabular-nums">
            {data.summary.cancelledCount}
          </div>
        </div>

        <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Filtered Matches
          </div>
          <div className="mt-1 font-display text-2xl font-bold text-navy-900 tabular-nums">
            {data.totalCount}
          </div>
        </div>
      </div>

      {canRegisterStudents && !isDraft && (
        <div
          role="status"
          className="rounded-md border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2.5"
        >
          <Lock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            Registration changes are locked because examination{" "}
            <strong>{examCode}</strong> is currently in <strong>{resultStatus}</strong> status.
          </span>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.ok ? "status" : "alert"}
          className={
            feedback.ok
              ? "rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900 flex items-start gap-2.5"
              : "rounded-md border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 flex items-start gap-2.5"
          }
        >
          {feedback.ok ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 flex items-center justify-between gap-3"
        >
          <span>{loadError}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void refreshCurrentView()}
          >
            Retry
          </Button>
        </div>
      )}

      {/* Search, Filters & Registrar Actions */}
      <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-col sm:flex-row gap-2 flex-1"
          >
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                aria-label="Search registered students"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by student name or admission number..."
                className="pl-9"
              />
            </div>

            <select
              aria-label="Filter by registration status"
              value={statusFilter}
              onChange={(e) =>
                handleStatusChange(
                  e.target.value as "ALL" | "REGISTERED" | "CANCELLED"
                )
              }
              className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-navy-900"
            >
              <option value="ALL">All Statuses</option>
              <option value="REGISTERED">Registered</option>
              <option value="CANCELLED">Cancelled</option>
            </select>

            {batchOptions.length > 0 && (
              <select
                aria-label="Filter by batch"
                value={batchFilter}
                onChange={(e) => handleBatchChange(e.target.value)}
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

            <Button type="submit" variant="outline" disabled={isLoading}>
              Search
            </Button>
          </form>

          {canRegisterStudents && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!canMutate}
                onClick={() => setSingleDialogOpen(true)}
              >
                <UserPlus className="h-4 w-4" />
                Register Student
              </Button>
              <Button
                type="button"
                size="sm"
                variant="accent"
                disabled={!canMutate}
                onClick={() => setBulkDialogOpen(true)}
              >
                <Users className="h-4 w-4" />
                Bulk Register
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Roster Table / Loading / Empty State */}
      {isLoading ? (
        <div className="rounded-md border border-slate-200 bg-white p-8 text-center">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-royal-600" />
          <p className="mt-2 text-xs text-slate-500">
            Loading registered students...
          </p>
        </div>
      ) : data.items.length === 0 ? (
        <div className="rounded-md border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-2">
          <Users className="mx-auto h-7 w-7 text-slate-400" />
          <p className="text-sm font-semibold text-navy-900">
            No Student Registrations Found
          </p>
          <p className="text-xs text-slate-600">
            {appliedSearch || statusFilter !== "ALL" || batchFilter !== "ALL"
              ? "Try clearing your search or filter selections."
              : canMutate
                ? "Use Register Student or Bulk Register to enroll eligible candidates."
                : "No students have been registered for this examination yet."}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto rounded-md border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Admission / Roll #</th>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Registered On / By</th>
                  <th className="px-4 py-3">Cancellation Reason</th>
                  {canRegisterStudents && (
                    <th className="px-4 py-3 text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((reg) => {
                  const rowBusy = isReactivating && reactivatingId === reg.id;
                  return (
                    <tr key={reg.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-semibold text-navy-900">
                        {reg.student.fullName}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-xs text-slate-700">
                        <div className="font-medium text-navy-900">
                          {reg.student.admissionNumber}
                        </div>
                        <div className="text-slate-500">
                          {reg.student.rollNumber
                            ? `Roll ${reg.student.rollNumber}`
                            : "No roll #"}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {reg.student.batch
                          ? `${reg.student.batch.code} — ${reg.student.batch.name}`
                          : "Unassigned"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            reg.status === "REGISTERED" ? "royal" : "neutral"
                          }
                        >
                          {reg.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 tabular-nums">
                        <div className="font-medium text-navy-900">
                          {reg.registeredAt.slice(0, 10)}
                        </div>
                        <div className="text-slate-500">
                          {reg.registeredBy?.fullName ?? "Staff"}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 max-w-xs">
                        {reg.status === "CANCELLED" && reg.cancelledReason ? (
                          <span>{reg.cancelledReason}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      {canRegisterStudents && (
                        <td className="px-4 py-3 text-right">
                          {reg.status === "REGISTERED" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!canMutate || !reg.canCancel || isReactivating}
                              title={
                                !canMutate
                                  ? "Requires DRAFT status"
                                  : !reg.canCancel
                                    ? "Cannot cancel once marks or results exist"
                                    : undefined
                              }
                              onClick={() => setCancelTarget(reg)}
                              className="text-red-700 hover:border-red-300 hover:bg-red-50"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Cancel
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!canMutate || isReactivating}
                              onClick={() => handleReactivate(reg)}
                            >
                              {rowBusy ? (
                                <>
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  Reactivating...
                                </>
                              ) : (
                                <>
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Reactivate
                                </>
                              )}
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {data.items.map((reg) => {
              const rowBusy = isReactivating && reactivatingId === reg.id;
              return (
                <div
                  key={reg.id}
                  className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm text-navy-900">
                        {reg.student.fullName}
                      </div>
                      <div className="text-xs text-slate-600 tabular-nums">
                        {reg.student.admissionNumber}
                        {reg.student.rollNumber
                          ? ` • Roll ${reg.student.rollNumber}`
                          : ""}
                      </div>
                    </div>
                    <Badge
                      variant={
                        reg.status === "REGISTERED" ? "royal" : "neutral"
                      }
                    >
                      {reg.status}
                    </Badge>
                  </div>

                  <div className="text-xs text-slate-600 space-y-1 tabular-nums">
                    <div>
                      Batch:{" "}
                      {reg.student.batch
                        ? `${reg.student.batch.code} — ${reg.student.batch.name}`
                        : "Unassigned"}
                    </div>
                    <div>
                      Registered: {reg.registeredAt.slice(0, 10)} by{" "}
                      {reg.registeredBy?.fullName ?? "Staff"}
                    </div>
                    {reg.status === "CANCELLED" && reg.cancelledReason && (
                      <div className="text-slate-700">
                        Reason: {reg.cancelledReason}
                      </div>
                    )}
                  </div>

                  {canRegisterStudents && (
                    <div className="flex justify-end pt-2 border-t border-slate-100">
                      {reg.status === "REGISTERED" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!canMutate || !reg.canCancel || isReactivating}
                          onClick={() => setCancelTarget(reg)}
                          className="text-red-700 hover:border-red-300 hover:bg-red-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Cancel
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!canMutate || isReactivating}
                          onClick={() => handleReactivate(reg)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {rowBusy ? "Reactivating..." : "Reactivate"}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Pagination */}
          {data.totalPages > 1 && (
            <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
              <span className="tabular-nums">
                Page {data.page} of {data.totalPages} ({data.totalCount} records)
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={data.page <= 1 || isLoading}
                  onClick={() => handlePageChange(data.page - 1)}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={data.page >= data.totalPages || isLoading}
                  onClick={() => handlePageChange(data.page + 1)}
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Registrar Dialogs */}
      {canRegisterStudents && (
        <>
          <StudentRegistrationDialog
            open={singleDialogOpen}
            onOpenChange={setSingleDialogOpen}
            examinationId={examinationId}
            examCode={examCode}
            onRegistered={(msg) => {
              setFeedback({ ok: true, message: msg });
              void refreshCurrentView();
            }}
          />

          <BulkRegistrationDialog
            open={bulkDialogOpen}
            onOpenChange={setBulkDialogOpen}
            examinationId={examinationId}
            examCode={examCode}
            onCompleted={(summary: BulkRegistrationSummary) => {
              setFeedback({
                ok: true,
                message: `Bulk registration complete: ${summary.registeredCount} registered, ${summary.reactivatedCount} reactivated, ${summary.alreadyRegisteredCount} already registered.`,
              });
              void refreshCurrentView();
            }}
          />

          <CancelRegistrationDialog
            open={Boolean(cancelTarget)}
            onOpenChange={(next) => {
              if (!next) setCancelTarget(null);
            }}
            examinationId={examinationId}
            registration={cancelTarget}
            onSuccess={(msg) => {
              setFeedback({ ok: true, message: msg });
              void refreshCurrentView();
            }}
          />
        </>
      )}
    </div>
  );
}
