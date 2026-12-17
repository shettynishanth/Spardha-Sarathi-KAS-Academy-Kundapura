"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Award,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Search,
} from "lucide-react";
import type { StudentPublishedResultsPayload } from "@/lib/services/examination-portal-results";
import { formatUtcTimestamp } from "@/components/erp/exams/exam-phase5-utils";
import {
  formatResultPercentage,
  formatResultTotals,
} from "@/components/erp/exams/exam-phase5-results-utils";
import {
  ExamResultOutcomeBadge,
  ExamTypeBadge,
} from "@/components/erp/exams/ExamStatusBadges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface StudentPublishedResultsPanelProps {
  studentId: string;
  initialResults: StudentPublishedResultsPayload;
}

export function StudentPublishedResultsPanel({
  studentId,
  initialResults,
}: StudentPublishedResultsPanelProps) {
  const [data, setData] = useState<StudentPublishedResultsPayload>(initialResults);
  const [searchInput, setSearchInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (data.status === "FORBIDDEN" || data.status === "NOT_FOUND") {
    return (
      <div className="rounded-md border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Published examination results are unavailable for this profile.
      </div>
    );
  }

  const loadPage = async (opts?: { search?: string; page?: number }) => {
    const q = opts?.search ?? searchInput.trim();
    const page = opts?.page ?? data.page;

    setIsLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (q) qs.set("search", q);
      qs.set("page", String(page));

      const res = await fetch(
        `/api/erp/students/${studentId}/results?${qs.toString()}`,
        {
          method: "GET",
          cache: "no-store",
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        data?: StudentPublishedResultsPayload;
        error?: { message?: string };
      };
      if (!res.ok || !json?.ok || !json?.data || json.data.status !== "OK") {
        throw new Error(
          json?.error?.message ?? "Failed to load published results."
        );
      }
      setData(json.data);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to load published results."
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-navy-900">
            Published Examination Results
          </h2>
          <p className="text-xs text-slate-600">
            Official scorecards for approved and published examinations only.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadPage({ search: searchInput.trim(), page: 1 });
          }}
          className="flex items-center gap-2"
        >
          <div className="relative min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              placeholder="Filter exam code or name..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-8 h-9 text-xs"
            />
          </div>
          <Button type="submit" variant="outline" size="sm" disabled={isLoading}>
            Search
          </Button>
        </form>
      </div>

      {error && (
        <div className="rounded-md border border-saffron-200 bg-saffron-50 px-4 py-3 text-xs text-saffron-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLoading ? (
        <div className="rounded-md border border-slate-200 bg-white p-10 text-center text-sm text-slate-600 flex items-center justify-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-royal-600" />
          <span>Loading published scorecards...</span>
        </div>
      ) : data.items.length === 0 ? (
        <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center space-y-1">
          <Award className="mx-auto h-6 w-6 text-slate-400" />
          <p className="text-sm font-medium text-navy-900">
            No Published Examination Results Yet
          </p>
          <p className="text-xs text-slate-500">
            Examination results appear here once evaluated, approved, and
            officially published.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {data.items.map((item) => (
            <div
              key={item.resultId}
              className="rounded-md border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-navy-900 bg-slate-100 px-2 py-0.5 rounded">
                      {item.examinationCode}
                    </span>
                    <ExamTypeBadge examType={item.examType} />
                    <ExamResultOutcomeBadge outcome={item.outcome} />
                  </div>
                  <h3 className="mt-1.5 font-display text-base font-bold text-navy-900">
                    {item.examinationName}
                  </h3>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {item.courseTitle} ({item.academicYearCode}) • Published{" "}
                    {formatUtcTimestamp(item.publishedAt)}
                  </p>
                </div>

                <div className="flex items-center gap-4 text-right tabular-nums">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-slate-500">
                      Total
                    </div>
                    <div className="text-base font-bold text-navy-900">
                      {formatResultTotals(
                        item.totalObtained,
                        item.totalMaxMarks
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-slate-500">
                      Percentage
                    </div>
                    <div className="text-base font-bold text-royal-700">
                      {item.outcome === "EXEMPT"
                        ? "N/A"
                        : formatResultPercentage(item.percentage)}
                    </div>
                  </div>
                  <Link
                    href={`/erp/exams/${item.examinationId}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-royal-600 hover:text-navy-900"
                  >
                    Scorecard
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {item.subjects.map((sub) => (
                  <Badge
                    key={sub.examSubjectId}
                    variant={
                      sub.subjectOutcome === "PASS"
                        ? "royal"
                        : sub.subjectOutcome === "FAIL"
                        ? "saffron"
                        : sub.subjectOutcome === "EXEMPT"
                        ? "gold"
                        : "neutral"
                    }
                    className="tabular-nums font-normal"
                  >
                    <strong className="font-mono mr-1">{sub.subjectCode}:</strong>
                    {sub.markStatus === "EVALUATED" && sub.marksObtained !== null
                      ? `${sub.marksObtained}/${sub.maxMarks}`
                      : sub.markStatus}
                  </Badge>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {data.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span className="tabular-nums">
            Page {data.page} of {data.totalPages} ({data.totalCount} total)
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page <= 1 || isLoading}
              onClick={() => void loadPage({ page: data.page - 1 })}
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page >= data.totalPages || isLoading}
              onClick={() => void loadPage({ page: data.page + 1 })}
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
