import type { Metadata } from "next";
import Link from "next/link";
import { Calendar, Pin } from "lucide-react";
import { ANNOUNCEMENTS } from "@/data/institute";
import { PageHero } from "@/components/shared/PageHero";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "News & Announcements",
  description:
    "Latest batch admission circulars, scholarship test dates, current affairs compendiums, and examination notifications.",
};

export default function NewsPage() {
  return (
    <>
      <PageHero
        eyebrow="Circulars & Alerts"
        title="News & Announcements"
        description="Official institute notifications, batch commencement notices, scholarship test circulars, and exam alerts."
        breadcrumbs={[{ label: "News & Announcements" }]}
      />

      <section className="py-16 bg-slate-50">
        <div className="container max-w-4xl space-y-6">
          {ANNOUNCEMENTS.map((item) => (
            <article
              key={item.id}
              id={item.slug}
              className="scroll-mt-24 rounded-md border border-slate-200 bg-white p-6 sm:p-8 space-y-4 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant="saffron">{item.category}</Badge>
                  {item.isPinned && (
                    <Badge variant="navyOutline" className="gap-1">
                      <Pin className="h-3 w-3" />
                      Pinned
                    </Badge>
                  )}
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 tabular-nums">
                  <Calendar className="h-3.5 w-3.5" />
                  {item.date}
                </span>
              </div>

              <h2 className="font-display text-xl sm:text-2xl font-bold text-navy-900">
                {item.title}
              </h2>

              <p className="text-sm font-medium text-royal-700">{item.summary}</p>

              <div className="space-y-2.5 text-sm text-slate-600 leading-relaxed pt-2 border-t border-slate-100">
                {item.fullContent.map((para, idx) => (
                  <p key={idx}>{para}</p>
                ))}
              </div>

              <div className="pt-2">
                <Button asChild variant="outline" size="sm">
                  <Link href="/admissions#enquiry">Enquire Regarding This Notice</Link>
                </Button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
