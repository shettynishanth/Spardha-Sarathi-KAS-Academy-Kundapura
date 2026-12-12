"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CircleDot } from "lucide-react";
import { COURSES, EXAM_VERTICALS, type ExamVertical } from "@/data/institute";
import { CourseCard } from "@/components/shared/CourseCard";
import { cn } from "@/lib/utils";

export function ProgrammesDirectory() {
  const [selectedVertical, setSelectedVertical] = useState<ExamVertical>("UPSC CSE");

  const activeGroup =
    EXAM_VERTICALS.find((v) => v.vertical === selectedVertical) ??
    EXAM_VERTICALS[0];
  const featuredCourses = COURSES.filter((c) => c.featured);

  return (
    <div className="space-y-12">
      {/* NMAMIT-inspired Interactive Exam Vertical Switcher + Tracks Panel */}
      <div className="rounded-md border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
        <div className="grid gap-8 lg:grid-cols-12 items-start">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
              Select Examination Track
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {EXAM_VERTICALS.map((group) => {
                const isActive = group.vertical === selectedVertical;
                return (
                  <button
                    key={group.vertical}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setSelectedVertical(group.vertical)}
                    className={cn(
                      "rounded-md px-4 py-3 text-left text-sm font-semibold border transition-all",
                      isActive
                        ? "bg-navy-900 text-white border-navy-900 shadow-sm"
                        : "bg-slate-50 text-navy-900 border-slate-200 hover:border-navy-700/40 hover:bg-white"
                    )}
                  >
                    {group.vertical}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              {activeGroup.subtitle}
            </p>
          </div>

          <div className="lg:col-span-7 lg:border-l lg:border-slate-200 lg:pl-8 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-display text-lg font-bold text-navy-900">
                {activeGroup.vertical} Programmes
              </h3>
              <Link
                href="/courses"
                className="text-xs font-semibold text-royal-600 hover:text-navy-900 inline-flex items-center gap-1"
              >
                All Programmes <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <ul className="divide-y divide-slate-100">
              {activeGroup.tracks.map((track) => (
                <li key={track.title}>
                  <Link
                    href={`/courses/${track.slug}`}
                    className="flex items-center justify-between gap-4 py-3.5 group"
                  >
                    <span className="inline-flex items-center gap-2.5 text-sm font-medium text-navy-900 group-hover:text-royal-600 transition-colors">
                      <CircleDot className="h-3.5 w-3.5 text-saffron-600 shrink-0" />
                      <span>{track.title}</span>
                    </span>
                    <span className="text-xs font-medium text-slate-500 shrink-0 tabular-nums">
                      {track.duration} →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Featured Course Cards Grid */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {featuredCourses.map((course) => (
          <CourseCard key={course.slug} course={course} />
        ))}
      </div>
    </div>
  );
}
