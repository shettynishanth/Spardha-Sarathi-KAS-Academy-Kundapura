"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Lock,
  RefreshCw,
  Search,
} from "lucide-react";
import { calculateExaminationResultsAction } from "@/app/erp/exams/actions";
import type { ExamLifecycleGovernanceContext } from "@/lib/services/examination-lifecycle";
import type { ExamLifecycleActorCapabilities } from "@/lib/services/examination-lifecycle-scope";
import type { ExamResultsPreviewPayload } from "@/lib/services/examination-results";
import type { ExamResultsActorCapabilities } from "@/lib/services/examination-results-scope";
import {
  EXAM_RESULT_OUTCOMES,
  EXAM_RESULT_OUTCOME_LABELS,
  type ExamResultsPreviewSortBy,
} from "@/lib/validations/stage4d-phase5-results";
import type { ExamResultsPreviewOk } from "@/components/erp/exams/exam-phase5-results-utils";
import { ResultsApprovalActionBar } from "@/components/erp/exams/ResultsApprovalActionBar";
import { ResultsPreviewSummary } from "@/components/erp/exams/ResultsPreviewSummary";
import { ResultsPreviewTable } from "@/components/erp/exams/ResultsPreviewTable";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface ResultsPreviewTabProps {
  examinationId: string;
  capabilities: ExamResultsActorCapabilities;
  isPortalOnlyView: boolean;
  initialPreview: ExamResultsPreviewPayload;
  lifecycleCapabilities?: ExamLifecycleActorCapabilities;
  governanceContext?: ExamLifecycleGovernanceContext | null;
  approvedBy?: { fullName: string; email: string } | null;
  approvedAt?: string | null;
  publishedBy?: { fullName: string; email: string } | null;
  publishedAt?: string | null;
  lastDecisionReason?: string | null;
}

export function ResultsPreviewTab({
  examinationId,
  capabilities,
  isPortalOnlyView,
  initialPreview,
  lifecycleCapabilities,
  governanceContext,
  approvedBy = null,
  approvedAt = null,
  publishedBy = null,
  publishedAt = null,
  lastDecisionReason = null,
}: ResultsPreviewTabProps) {
  const router = useRouter();
  const [previewState, setPreviewState] =
    useState<ExamResultsPreviewPayload>(initialPreview);
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState<string>("ALL");
  const [batchFilter, setBatchFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] =
    useState<ExamResultsPreviewSortBy>("totalObtained");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(
    initialPreview.status === "OK" ? initialPreview.page : 1
  );

  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [calcReason, setCalcReason] = useState("");
  const [calcError, setCalcError] = useState<string | null>(null);
  const [isCalculating, startCalcTransition] = useTransition();

  useEffect(() => {
    setPreviewState(initialPreview);
  }, [initialPreview]);

  if (isPortalOnlyView || !capabilities.canPreviewResults) {
    return (
      <div className="rounded-md border border-slate-200 bg-white p-8 text-center space-y-2">
        <Lock className="mx-auto h-6 w-6 text-slate-400" />
        <p className="font-semibold text-navy-900">
          Results Calculation &amp; Preview Restricted
        </p>
        <p className="text-xs text-slate-600">
          Pre-approval result calculation and preview are restricted to
          authorized examination reviewers and management within branch scope.
        </p>
      </div>
    );
  }

  if (previewState.status !== "OK") {
    return (
      <div className="rounded-md border border-saffron-200 bg-saffron-50 p-6 text-sm text-saffron-700 flex items-start gap-2.5">
        <Lock className="h-5 w-5 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">
            {previewState.status === "FORBIDDEN"
              ? "Results Preview Access Denied"
              : "Examination Results Unavailable"}
          </p>
          <p className="mt-1 text-xs">
            You do not have permission to view results for this examination.
          </p>
        </div>
      </div>
    );
  }

  const okPreview: ExamResultsPreviewOk = previewState;

  const fetchPreview = async (opts?: {
    search?: string;
    outcome?: string;
    batchId?: string;
    sortBy?: ExamResultsPreviewSortBy;
    sortOrder?: "asc" | "desc";
    page?: number;
  }) => {
    const nextSearch = opts?.search ?? appliedSearch;
    const nextOutcome = opts?.outcome ?? outcomeFilter;
    const nextBatchId = opts?.batchId ?? batchFilter;
    const nextSortBy = opts?.sortBy ?? sortBy;
    const nextSortOrder = opts?.sortOrder ?? sortOrder;
    const nextPage = opts?.page ?? page;

    setIsLoading(true);
    setLoadError(null);
    try {
      const qs = new URLSearchParams();
      if (nextSearch) qs.set("search", nextSearch);
      if (nextOutcome !== "ALL") qs.set("outcome", nextOutcome);
      if (nextBatchId !== "ALL") qs.set("batchId", nextBatchId);
      qs.set("sortBy", nextSortBy);
      qs.set("sortOrder", nextSortOrder);
      qs.set("page", String(nextPage));

      const res = await fetch(
        `/api/erp/exams/${examinationId}/results?${qs.toString()}`,
        {
          method: "GET",
          cache: "no-store",
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        data?: ExamResultsPreviewPayload;
        error?: { message?: string };
        message?: string;
      };
      const nextPreview = json?.data;
      if (!res.ok || !json?.ok || !nextPreview || nextPreview.status !== "OK") {
        throw new Error(
          json?.error?.message ??
            json?.message ??
            "Failed to load examination results preview."
        );
      }
      setPreviewState(nextPreview);
      setPage(nextPreview.page);
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error
          ? err.message
          : "Failed to load examination results preview."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCalculateConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setCalcError(null);
    setFeedback(null);

    const trimmed = calcReason.trim();
    if (trimmed.length > 300) {
      setCalcError("Calculation note cannot exceed 300 characters.");
      return;
    }

    startCalcTransition(async () => {
      const res = await calculateExaminationResultsAction(
        examinationId,
        trimmed || undefined
      );
      if (!res.ok) {
        setCalcError(res.message ?? "Failed to calculate examination results.");
        return;
      }

      setCalcReason("");
      setConfirmOpen(false);
      setFeedback({
        ok: true,
        message:
          res.message ?? "Examination results calculated and saved.",
      });
      await fetchPreview({ page: 1 });
      router.refresh();
    });
  };

  const hasSavedResults = okPreview.summary.persistedResultCount > 0;
  const actionLabel = hasSavedResults
    ? "Recalculate Results"
    : "Calculate Results";

  return (
    <div className="space-y-4">
      <ResultsPreviewSummary preview={okPreview} />

      {lifecycleCapabilities &&
        (lifecycleCapabilities.canApproveResults ||
          lifecycleCapabilities.canPublishResults) && (
          <ResultsApprovalActionBar
            examinationId={examinationId}
            examCode={okPreview.examination.code}
            resultStatus={okPreview.examination.resultStatus}
            isActive={okPreview.examination.isActive}
            calculationState={okPreview.calculationState}
            hasUnexpectedOrphans={okPreview.unexpectedOrphanResults.length > 0}
            activeRegisteredCount={okPreview.summary.activeRegisteredCount}
            persistedResultCount={okPreview.summary.persistedResultCount}
            approvedBy={approvedBy}
            approvedAt={approvedAt}
            publishedBy={publishedBy}
            publishedAt={publishedAt}
            lastDecisionReason={lastDecisionReason}
            lifecycleCapabilities={lifecycleCapabilities}
            separationOfDuties={
              governanceContext?.separationOfDuties ?? {
                allowed: true,
                participatedRoles: [],
              }
            }
            onTransitionSuccess={async () => {
              await fetchPreview({ page: 1 });
              router.refresh();
            }}
          />
        )}

      {/* Action & Governance Toolbar */}
      <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h4 className="font-display text-sm font-bold text-navy-900">
              Result Persistence Controls
            </h4>
            <p className="text-xs text-slate-600">
              Calculating or recalculating saves the latest{" "}
              <span className="font-mono">ExamStudentResult</span> row per
              registered student while keeping examination status at{" "}
              <strong>UNDER_REVIEW</strong>. Approval, rejection, publication,
              and reopening are enforced through the governance controls above.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isLoading}
              onClick={() => void fetchPreview()}
            >
              <RefreshCw
                className={`mr-2 h-4 w-4 ${isLoading ? "animate-spin" : ""}`}
              />
              Refresh Preview
            </Button>

            {capabilities.canCalculateResults && (
              <Button
                type="button"
                variant="royal"
                disabled={!okPreview.canCalculateNow || isCalculating}
                onClick={() => {
                  setCalcError(null);
                  setConfirmOpen(true);
                }}
              >
                <Calculator className="mr-2 h-4 w-4" />
                {actionLabel}
              </Button>
            )}
          </div>
        </div>

        {!okPreview.canCalculateNow && okPreview.calculationBlockReason && (
          <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 text-navy-900 shrink-0" />
            <span>{okPreview.calculationBlockReason}</span>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-md border px-4 py-3 text-xs flex items-center gap-2 ${
            feedback.ok
              ? "border-royal-200 bg-royal-50 text-royal-800"
              : "border-saffron-200 bg-saffron-50 text-saffron-700"
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {loadError && (
        <div className="rounded-md border border-saffron-200 bg-saffron-50 px-4 py-3 text-xs text-saffron-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Search, Filter & Sort Toolbar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setAppliedSearch(searchInput.trim());
          void fetchPreview({ search: searchInput.trim(), page: 1 });
        }}
        className="flex flex-wrap items-center gap-2.5 rounded-md border border-slate-200 bg-white p-3 shadow-sm"
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            type="text"
            placeholder="Search by student name, admission #, or roll #..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>

        <Button type="submit" variant="outline" size="sm" disabled={isLoading}>
          Search
        </Button>

        <select
          aria-label="Filter results by outcome"
          value={outcomeFilter}
          onChange={(e) => {
            setOutcomeFilter(e.target.value);
            void fetchPreview({ outcome: e.target.value, page: 1 });
          }}
          className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-navy-900 focus:border-royal-600 focus:outline-none"
        >
          <option value="ALL">All Outcomes</option>
          {EXAM_RESULT_OUTCOMES.map((out) => (
            <option key={out} value={out}>
              {EXAM_RESULT_OUTCOME_LABELS[out]}
            </option>
          ))}
        </select>

        {okPreview.availableBatches.length > 1 && (
          <select
            aria-label="Filter results by batch"
            value={batchFilter}
            onChange={(e) => {
              setBatchFilter(e.target.value);
              void fetchPreview({ batchId: e.target.value, page: 1 });
            }}
            className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-navy-900 focus:border-royal-600 focus:outline-none"
          >
            <option value="ALL">All Batches</option>
            {okPreview.availableBatches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Sort results"
          value={`${sortBy}:${sortOrder}`}
          onChange={(e) => {
            const [nextBy, nextOrder] = e.target.value.split(":") as [
              ExamResultsPreviewSortBy,
              "asc" | "desc",
            ];
            setSortBy(nextBy);
            setSortOrder(nextOrder);
            void fetchPreview({
              sortBy: nextBy,
              sortOrder: nextOrder,
              page: 1,
            });
          }}
          className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-navy-900 focus:border-royal-600 focus:outline-none"
        >
          <option value="totalObtained:desc">Total Marks (High to Low)</option>
          <option value="totalObtained:asc">Total Marks (Low to High)</option>
          <option value="percentage:desc">Percentage (High to Low)</option>
          <option value="percentage:asc">Percentage (Low to High)</option>
          <option value="studentName:asc">Student Name (A–Z)</option>
          <option value="admissionNumber:asc">Admission # (Asc)</option>
        </select>
      </form>

      {isLoading ? (
        <div className="rounded-md border border-slate-200 bg-white p-10 text-center text-sm text-slate-600 flex items-center justify-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-royal-600" />
          <span>Loading results preview...</span>
        </div>
      ) : (
        <ResultsPreviewTable items={okPreview.items} />
      )}

      {okPreview.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span className="tabular-nums">
            Showing page {okPreview.page} of {okPreview.totalPages} (
            {okPreview.totalCount} student(s))
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={okPreview.page <= 1 || isLoading}
              onClick={() => void fetchPreview({ page: okPreview.page - 1 })}
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={okPreview.page >= okPreview.totalPages || isLoading}
              onClick={() => void fetchPreview({ page: okPreview.page + 1 })}
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <form onSubmit={handleCalculateConfirm}>
            <DialogHeader>
              <DialogTitle>
                {hasSavedResults
                  ? `Recalculate Results — ${okPreview.examination.code}`
                  : `Calculate Results — ${okPreview.examination.code}`}
              </DialogTitle>
              <DialogDescription>
                {hasSavedResults
                  ? "This updates the latest ExamStudentResult row for each active registered student using current submitted marks and passing rules. Examination status stays UNDER_REVIEW."
                  : "This computes and saves ExamStudentResult records for all active registered students from submitted marks while keeping examination status at UNDER_REVIEW."}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="calculate-results-reason"
                  className="text-xs font-semibold text-navy-900"
                >
                  Audit Note (Optional, max 300 chars)
                </label>
                <textarea
                  id="calculate-results-reason"
                  rows={3}
                  maxLength={300}
                  value={calcReason}
                  onChange={(e) => setCalcReason(e.target.value)}
                  placeholder="Optional review note (e.g., Recalculated after GS1 correction)..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-navy-900 focus:border-royal-600 focus:outline-none"
                />
              </div>

              {calcError && (
                <div className="rounded-md border border-saffron-200 bg-saffron-50 px-3 py-2 text-xs text-saffron-700 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{calcError}</span>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                disabled={isCalculating}
                onClick={() => setConfirmOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="royal" disabled={isCalculating}>
                {isCalculating ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Calculator className="mr-2 h-4 w-4" />
                )}
                Confirm {actionLabel}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
