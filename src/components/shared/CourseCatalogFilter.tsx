"use client";

import { useMemo, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { COURSES, type ExamVertical } from "@/data/institute";
import { CourseCard } from "@/components/shared/CourseCard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const VERTICAL_FILTERS: ("All" | ExamVertical)[] = [
  "All",
  "UPSC CSE",
  "State PSC",
  "SSC & Railways",
  "Banking & Insurance",
  "Defence",
];

const MODE_FILTERS = ["All", "Offline", "Hybrid", "Online"] as const;

export function CourseCatalogFilter() {
  const [vertical, setVertical] = useState<"All" | ExamVertical>("All");
  const [mode, setMode] = useState<(typeof MODE_FILTERS)[number]>("All");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return COURSES.filter((course) => {
      if (vertical !== "All" && course.vertical !== vertical) return false;
      if (mode !== "All" && course.mode !== mode) return false;
      if (
        q &&
        !course.title.toLowerCase().includes(q) &&
        !course.summary.toLowerCase().includes(q) &&
        !course.code.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [vertical, mode, query]);

  return (
    <div className="space-y-8">
      <div className="rounded-md border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Filter courses by keyword"
              placeholder="Search by course title, exam, or code..."
              className="pl-9"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 mr-1">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Mode:
            </span>
            {MODE_FILTERS.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  "rounded-sm px-3 py-1.5 text-xs font-semibold border transition-colors",
                  mode === m
                    ? "bg-royal-600 text-white border-royal-600"
                    : "bg-slate-50 text-navy-900 border-slate-200 hover:bg-slate-100"
                )}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
          {VERTICAL_FILTERS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={vertical === v}
              onClick={() => setVertical(v)}
              className={cn(
                "rounded-md px-3.5 py-2 text-xs font-semibold border transition-colors",
                vertical === v
                  ? "bg-navy-900 text-white border-navy-900"
                  : "bg-white text-navy-900 border-slate-200 hover:border-navy-700/40"
              )}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-12 text-center space-y-3">
          <p className="font-display text-lg font-bold text-navy-900">
            No programmes match your selected filters
          </p>
          <p className="text-sm text-slate-600">
            Reset the exam vertical or mode filter to view all available batches.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setVertical("All");
              setMode("All");
              setQuery("");
            }}
          >
            Reset Filters
          </Button>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((course) => (
            <CourseCard key={course.slug} course={course} />
          ))}
        </div>
      )}
    </div>
  );
}
