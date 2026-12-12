import type { Metadata } from "next";
import Link from "next/link";
import { FACULTY } from "@/data/institute";
import { PageHero } from "@/components/shared/PageHero";
import { FacultyCard } from "@/components/shared/FacultyCard";
import { SectionHeading } from "@/components/shared/SectionHeading";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Faculty & Academic Mentors",
  description:
    "Meet our senior faculty, subject heads, and interview mentors guiding UPSC, State PSC, SSC, Banking, and Defence aspirants.",
};

export default function FacultyPage() {
  return (
    <>
      <PageHero
        eyebrow="Academic Leadership"
        title="Faculty & Mentors"
        description="Dedicated full-time educators, former civil/defence officers, and subject specialists committed to conceptual rigour and personal answer evaluation."
        breadcrumbs={[{ label: "Faculty" }]}
      />

      <section className="py-16 bg-slate-50">
        <div className="container space-y-10">
          <SectionHeading
            eyebrow="Department Heads & Mentors"
            title="Core Teaching Faculty"
            description="Every core module is taught end-to-end by subject specialists who also oversee weekly evaluation clinics."
          />

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {FACULTY.map((member) => (
              <FacultyCard key={member.id} member={member} />
            ))}
          </div>
        </div>
      </section>

      <section className="py-14 bg-white border-t border-slate-200">
        <div className="container flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-navy-900">
              Attend an Open Faculty Orientation Session
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Experience our teaching methodology directly before enrolling in a cohort.
            </p>
          </div>
          <Button asChild variant="accent">
            <Link href="/events">View Upcoming Sessions</Link>
          </Button>
        </div>
      </section>
    </>
  );
}
