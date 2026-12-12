import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, Building2, Compass, ShieldCheck } from "lucide-react";
import { INSTITUTE_CONFIG } from "@/config/site";
import { WHY_CHOOSE_PILLARS } from "@/data/institute";
import { PageHero } from "@/components/shared/PageHero";
import { SectionHeading } from "@/components/shared/SectionHeading";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "About the Institute",
  description: `Learn about the academic vision, pedagogy, and multi-branch infrastructure of ${INSTITUTE_CONFIG.name}.`,
};

export default function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About the Institute"
        title="Academic Integrity, Structured Mentorship & Long-Term Outcomes"
        description={`Founded in ${INSTITUTE_CONFIG.establishedYear}, ${INSTITUTE_CONFIG.name} delivers disciplined coaching for UPSC, State PSC, SSC, Banking, and Defence aspirants.`}
        breadcrumbs={[{ label: "About the Institute" }]}
      />

      <section className="py-16 bg-white">
        <div className="container grid gap-10 lg:grid-cols-12 items-center">
          <div className="lg:col-span-6 space-y-5">
            <SectionHeading
              eyebrow="Our Vision & Pedagogy"
              title="Beyond Rote Lectures: Building Analytical Public Servants"
            />
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Competitive examinations in India increasingly test conceptual integration, ethical judgement, and time-pressured analytical precision. Our curriculum bridges foundational NCERT and standard academic texts with current policy debates, regular objective drills, and rigorous written evaluation.
            </p>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Every campus operates under standardized academic calendars, transparent attendance monitoring, and capped batch sizes so no aspirant becomes invisible in a crowd.
            </p>

            <div className="grid sm:grid-cols-2 gap-4 pt-2">
              <div className="rounded-md border border-slate-200 p-4 bg-slate-50">
                <Compass className="h-5 w-5 text-saffron-600 mb-2" />
                <h3 className="font-display text-sm font-bold text-navy-900">Mission</h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Deliver transparent, mentor-led coaching with measurable weekly feedback and high academic ethics.
                </p>
              </div>
              <div className="rounded-md border border-slate-200 p-4 bg-slate-50">
                <ShieldCheck className="h-5 w-5 text-royal-600 mb-2" />
                <h3 className="font-display text-sm font-bold text-navy-900">Governance</h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Led by career academicians and subject heads overseeing syllabus completion and faculty quality.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-4">
            <div className="rounded-md border border-slate-200 overflow-hidden">
              <img
                src="/images/hero-academy.svg"
                alt="Academic building and lecture theatre"
                className="w-full aspect-[16/10] object-cover"
              />
            </div>
            <blockquote className="rounded-md border-l-4 border-saffron-600 bg-slate-50 p-5">
              <p className="font-serif italic text-sm sm:text-base text-navy-900 leading-relaxed">
                &ldquo;Consistent daily discipline, honest feedback on written answers, and conceptual clarity outlast every short-term shortcut in competitive examinations.&rdquo;
              </p>
              <footer className="mt-2 text-xs font-semibold text-slate-600">
                — Academic Council, {INSTITUTE_CONFIG.shortName}
              </footer>
            </blockquote>
          </div>
        </div>
      </section>

      <section className="py-16 bg-slate-50 border-y border-slate-200">
        <div className="container space-y-10">
          <SectionHeading
            eyebrow="Three-Stage Preparation Architecture"
            title="How Our Classroom & Mentorship Cycle Works"
          />
          <div className="grid gap-6 md:grid-cols-3">
            {[
              {
                icon: BookOpen,
                stage: "Stage 1 • Foundation",
                title: "Concept Mastery & Integrated Notes",
                text: "Daily 3-hour conceptual classes anchored to standard reference books and curated printed handouts.",
              },
              {
                icon: Compass,
                stage: "Stage 2 • Consolidation",
                title: "Weekly Sectional & Mains Drills",
                text: "Scheduled Prelims MCQ and Mains descriptive tests with line-by-line evaluation within 48 hours.",
              },
              {
                icon: Building2,
                stage: "Stage 3 • Readiness",
                title: "Full-Length Simulators & Interview Prep",
                text: "All-India timed test simulations, current-affairs revision clinics, and mock personality panels.",
              },
            ].map((item) => (
              <div
                key={item.stage}
                className="rounded-md border border-slate-200 bg-white p-6 space-y-3"
              >
                <item.icon className="h-6 w-6 text-royal-600" />
                <div className="text-xs font-bold uppercase tracking-wider text-saffron-700">
                  {item.stage}
                </div>
                <h3 className="font-display text-lg font-bold text-navy-900">
                  {item.title}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 bg-white">
        <div className="container space-y-10">
          <SectionHeading
            eyebrow="Study Centres"
            title="Multi-Branch Campus Network"
            description="Standardized faculty pedagogy and reading room facilities across our active centres."
          />

          <div className="grid gap-6 md:grid-cols-3">
            {INSTITUTE_CONFIG.branches.map((branch) => (
              <div
                key={branch.id}
                className="rounded-md border border-slate-200 bg-white p-6 space-y-2.5"
              >
                <div className="text-xs font-bold uppercase tracking-wider text-royal-600">
                  {branch.code} {branch.isHeadquarters ? "• HQ" : ""}
                </div>
                <h3 className="font-display text-lg font-bold text-navy-900">
                  {branch.name}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {branch.address}
                </p>
                <p className="text-xs text-slate-500 pt-1">{branch.timings}</p>
              </div>
            ))}
          </div>

          <div className="rounded-md bg-navy-900 text-white p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <h3 className="font-display text-xl font-bold text-white">
                Explore Our {WHY_CHOOSE_PILLARS.length} Academic Commitments &amp; Programmes
              </h3>
              <p className="mt-1 text-sm text-slate-300">
                Schedule a campus visit or speak to a subject mentor before choosing your batch.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Button asChild variant="accent">
                <Link href="/courses">
                  Browse Courses <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild variant="outlineLight">
                <Link href="/contact">Contact Us</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
