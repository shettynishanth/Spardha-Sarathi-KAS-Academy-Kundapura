"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell, ChevronRight, Phone } from "lucide-react";
import { ANNOUNCEMENTS } from "@/data/institute";
import { INSTITUTE_CONFIG } from "@/config/site";

export function AnnouncementBar() {
  const pinned = ANNOUNCEMENTS.filter((a) => a.isPinned);
  const items = pinned.length > 0 ? pinned : ANNOUNCEMENTS.slice(0, 2);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (items.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % items.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [items.length]);

  const current = items[index];

  return (
    <div className="bg-navy-950 text-white border-b border-white/10">
      <div className="container flex flex-col gap-1.5 py-2 text-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-sm bg-saffron-600 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white">
            <Bell className="h-3 w-3" />
            Notice
          </span>
          <Link
            href={`/news#${current.slug}`}
            className="truncate text-slate-200 hover:text-white transition-colors flex items-center gap-1"
          >
            <span className="truncate">{current.title}</span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-saffron-500" />
          </Link>
        </div>

        <div className="hidden md:flex items-center gap-5 shrink-0 text-slate-300">
          <a
            href={`tel:${INSTITUTE_CONFIG.helplinePhone.replace(/\s+/g, "")}`}
            className="inline-flex items-center gap-1.5 hover:text-white transition-colors tabular-nums"
          >
            <Phone className="h-3 w-3 text-saffron-500" />
            <span>Admissions Helpline: {INSTITUTE_CONFIG.helplinePhone}</span>
          </a>
          <span className="h-3 w-px bg-white/20" aria-hidden="true" />
          <Link href="/events" className="hover:text-white transition-colors">
            Scholarship Test
          </Link>
          <Link href="/admissions" className="font-semibold text-saffron-500 hover:text-saffron-100 transition-colors">
            {INSTITUTE_CONFIG.admissionCycleLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
