import type { Metadata } from "next";
import Link from "next/link";
import { Calendar, Clock, MapPin, Monitor } from "lucide-react";
import { EVENTS } from "@/data/institute";
import { PageHero } from "@/components/shared/PageHero";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Events, Workshops & Seminars",
  description:
    "Join orientation sessions, scholarship screening tests, Mains answer writing workshops, and speed clinics.",
};

export default function EventsPage() {
  return (
    <>
      <PageHero
        eyebrow="Academic Calendar"
        title="Upcoming Events & Workshops"
        description="Open strategy conclaves, scholarship screening tests, and subject workshops across our campuses and online stream."
        breadcrumbs={[{ label: "Events" }]}
      />

      <section className="py-16 bg-slate-50">
        <div className="container grid gap-6 md:grid-cols-2">
          {EVENTS.map((evt) => (
            <article
              key={evt.id}
              className="flex flex-col justify-between rounded-md border border-slate-200 bg-white p-6 sm:p-7 space-y-5 shadow-sm"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="royal">{evt.category}</Badge>
                  <Badge variant="neutral" className="gap-1">
                    <Monitor className="h-3 w-3" />
                    {evt.mode}
                  </Badge>
                </div>

                <h2 className="font-display text-xl font-bold text-navy-900">
                  {evt.title}
                </h2>

                <p className="text-sm text-slate-600 leading-relaxed">
                  {evt.description}
                </p>

                <dl className="space-y-2 pt-3 border-t border-slate-100 text-xs sm:text-sm text-slate-600">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-saffron-600 shrink-0" />
                    <span className="font-semibold text-navy-900 tabular-nums">
                      {evt.date}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-royal-600 shrink-0" />
                    <span className="tabular-nums">{evt.time}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="h-4 w-4 text-navy-700 shrink-0 mt-0.5" />
                    <span>{evt.venue}</span>
                  </div>
                </dl>
              </div>

              <div>
                <Button asChild variant="accent" className="w-full sm:w-auto">
                  <Link href="/admissions#enquiry">Reserve Seat / Request Link</Link>
                </Button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
