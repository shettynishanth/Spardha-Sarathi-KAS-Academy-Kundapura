"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Megaphone } from "lucide-react";
import { ANNOUNCEMENTS } from "@/data/institute";

export function AnnouncementsStrip() {
  const [index, setIndex] = useState(0);
  const current = ANNOUNCEMENTS[index];

  const handlePrev = () =>
    setIndex((prev) => (prev - 1 + ANNOUNCEMENTS.length) % ANNOUNCEMENTS.length);
  const handleNext = () =>
    setIndex((prev) => (prev + 1) % ANNOUNCEMENTS.length);

  return (
    <div className="container -mt-8 relative z-20">
      <div className="rounded-md border border-slate-200 bg-white shadow-lg overflow-hidden grid md:grid-cols-12">
        <Link
          href="/news"
          className="md:col-span-3 bg-navy-900 text-white px-6 py-4 flex items-center justify-between md:justify-start gap-3 hover:bg-navy-800 transition-colors"
        >
          <div className="flex items-center gap-3">
            <Megaphone className="h-5 w-5 text-saffron-500 shrink-0" />
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-300">
                Click to View All
              </div>
              <div className="font-display text-sm font-bold tracking-wide">
                ANNOUNCEMENTS
              </div>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-saffron-500 md:hidden" />
        </Link>

        <div className="md:col-span-9 px-6 py-4 flex items-center justify-between gap-4 bg-white">
          <div className="min-w-0" aria-live="polite">
            <div className="flex items-center gap-2 text-xs text-slate-500 mb-0.5">
              <span className="font-semibold text-royal-600">{current.category}</span>
              <span>•</span>
              <span className="tabular-nums">{current.date}</span>
            </div>
            <Link
              href={`/news#${current.slug}`}
              className="block font-semibold text-sm sm:text-base text-navy-900 hover:text-royal-600 transition-colors truncate"
            >
              {current.title}
            </Link>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous announcement"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-navy-900 hover:bg-slate-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next announcement"
              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-navy-900 hover:bg-slate-100"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
