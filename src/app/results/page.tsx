import type { Metadata } from "next";
import Link from "next/link";
import { Info } from "lucide-react";
import { INSTITUTE_CONFIG } from "@/config/site";
import { ACHIEVEMENTS } from "@/data/institute";
import { PageHero } from "@/components/shared/PageHero";
import { SectionHeading } from "@/components/shared/SectionHeading";
import { AchievementCard } from "@/components/shared/AchievementCard";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Results & Achievements",
  description:
    "Illustrative aspirant outcomes, merit qualifiers, and programme benchmarks across UPSC, State PSC, SSC, and Banking tracks.",
};

export default function ResultsPage() {
  return (
    <>
      <PageHero
        eyebrow="Hall of Merit"
        title="Results & Student Achievements"
        description="Celebrating disciplined preparation, answer-writing mastery, and merit outcomes across competitive examination verticals."
        breadcrumbs={[{ label: "Results & Achievements" }]}
      />

      <section className="py-16 bg-white">
        <div className="container space-y-10">
          <div className="rounded-md border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-xs sm:text-sm text-amber-900">
            <Info className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong>Transparency Notice:</strong> The profiles and metrics below are illustrative Stage 1 sample placeholders designed to preview the layout. Replace <code className="font-mono">ACHIEVEMENTS</code> in <code className="font-mono">src/data/institute.ts</code> and <code className="font-mono">INSTITUTE_CONFIG.illustrativeStats</code> with audited institute records before production launch.
            </div>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {INSTITUTE_CONFIG.illustrativeStats.map((stat) => (
              <div
                key={stat.id}
                className="rounded-md border border-slate-200 bg-navy-900 text-white p-6"
              >
                <div className="font-display text-3xl font-bold text-saffron-500 tabular-nums">
                  {stat.value}
                </div>
                <div className="mt-2 font-semibold text-sm">{stat.label}</div>
                <p className="mt-1 text-xs text-slate-300">{stat.note}</p>
              </div>
            ))}
          </div>

          <SectionHeading
            eyebrow="Aspirant Stories"
            title="Illustrative Merit Profiles & Testimonials"
          />

          <div className="grid gap-6 md:grid-cols-2">
            {ACHIEVEMENTS.map((item) => (
              <AchievementCard key={item.id} item={item} />
            ))}
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-navy-900">
                Begin Your Structured Preparation Journey
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Explore upcoming UPSC, State PSC, SSC, and Banking cohorts.
              </p>
            </div>
            <Button asChild variant="accent">
              <Link href="/admissions#enquiry">Apply for Next Batch</Link>
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
