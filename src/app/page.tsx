import Link from "next/link";
import {
  ArrowRight,
  BookOpenCheck,
  Calendar,
  CheckCircle2,
  MapPin,
  PhoneCall,
  ShieldCheck,
  Users,
} from "lucide-react";
import { INSTITUTE_CONFIG } from "@/config/site";
import {
  ACHIEVEMENTS,
  ANNOUNCEMENTS,
  EVENTS,
  FACULTY,
  GALLERY_ITEMS,
  WHY_CHOOSE_PILLARS,
} from "@/data/institute";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SectionHeading } from "@/components/shared/SectionHeading";
import { MotionFadeIn } from "@/components/shared/MotionFadeIn";
import { AnnouncementsStrip } from "@/components/home/AnnouncementsStrip";
import { ProgrammesDirectory } from "@/components/home/ProgrammesDirectory";
import { FacultyCard } from "@/components/shared/FacultyCard";
import { AchievementCard } from "@/components/shared/AchievementCard";
import { EnquiryForm } from "@/components/forms/EnquiryForm";

export default function HomePage() {
  const featuredFaculty = FACULTY.filter((f) => f.featuredOnHome).slice(0, 4);

  return (
    <>
      {/* 1. Large Premium Institutional Hero Section */}
      <section className="relative bg-navy-950 text-white overflow-hidden border-b border-navy-800">
        <div className="absolute inset-0 opacity-35">
          <img
            src="/images/hero-academy.svg"
            alt="Academic campus lecture hall architecture"
            className="h-full w-full object-cover"
          />
        </div>
        <div className="absolute inset-0 bg-gradient-to-r from-navy-950 via-navy-950/92 to-navy-900/70" />

        <div className="container relative z-10 py-16 sm:py-24 lg:py-28">
          <div className="grid gap-12 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-sm border border-saffron-500/35 bg-saffron-600/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-saffron-100">
                <span>{INSTITUTE_CONFIG.admissionCycleLabel}</span>
                <span>•</span>
                <span>Offline, Hybrid &amp; Live Online</span>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl lg:text-[3.25rem] font-bold tracking-tight text-white leading-[1.12]">
                Disciplined Academic Mentorship for{" "}
                <span className="text-saffron-500">Civil Services</span> &amp;
                Competitive Exams
              </h1>

              <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
                {INSTITUTE_CONFIG.name} combines university-grade classroom rigour, 48-hour Mains answer evaluation, and structured Prelims/Tier-II test series across {INSTITUTE_CONFIG.branches.length} study centres.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <Button asChild variant="accent" size="lg">
                  <Link href="/admissions#enquiry">
                    Apply / Book Counseling
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button asChild variant="outlineLight" size="lg">
                  <Link href="/courses">Explore All Programmes</Link>
                </Button>
              </div>

              <div className="pt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-saffron-500" />
                  UPSC CSE • State PSC • SSC • Banking • Defence
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-saffron-500" />
                  Small Cohort Cap (1:45 Mentorship)
                </span>
              </div>
            </div>

            {/* Right Editorial Quick-Intake Panel */}
            <div className="lg:col-span-5">
              <div className="rounded-md border border-white/15 bg-navy-900/90 p-6 sm:p-7 space-y-5 shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-saffron-500">
                    Upcoming Batch Intakes
                  </span>
                  <Link
                    href="/courses"
                    className="text-xs font-medium text-slate-300 hover:text-white"
                  >
                    Full Calendar →
                  </Link>
                </div>

                <ul className="space-y-3.5 text-sm">
                  {[
                    {
                      name: "UPSC CSE GS Prelims-cum-Mains",
                      date: "15 Dec 2026",
                      mode: "Morning / Evening",
                      href: "/courses/upsc-cse-gs-prelims-cum-mains-integrated",
                    },
                    {
                      name: "SSC CGL & CHSL Tier I+II",
                      date: "12 Dec 2026",
                      mode: "Afternoon / Weekend",
                      href: "/courses/ssc-cgl-chsl-comprehensive-batch",
                    },
                    {
                      name: "State PSC Integrated Foundation",
                      date: "05 Jan 2027",
                      mode: "Morning Batch",
                      href: "/courses/state-psc-integrated-foundation",
                    },
                  ].map((batch) => (
                    <li
                      key={batch.name}
                      className="rounded-md border border-white/10 bg-navy-950/60 p-3.5 hover:border-saffron-500/50 transition-colors"
                    >
                      <Link href={batch.href} className="block">
                        <div className="font-semibold text-white">{batch.name}</div>
                        <div className="mt-1 flex items-center justify-between text-xs text-slate-300">
                          <span className="tabular-nums">{batch.date}</span>
                          <span className="text-saffron-500">{batch.mode}</span>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>

                <div className="pt-1 flex items-center justify-between text-xs text-slate-300">
                  <span>All-India Scholarship Test: 06 Dec 2026</span>
                  <Link
                    href="/events"
                    className="font-semibold text-white underline underline-offset-4 hover:text-saffron-500"
                  >
                    Details
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. NMAMIT-Inspired Floating Split Announcements Strip */}
      <AnnouncementsStrip />

      {/* 3. Institute Introduction */}
      <section className="py-16 sm:py-20 bg-white">
        <div className="container">
          <div className="grid gap-10 lg:grid-cols-12 items-center">
            <MotionFadeIn className="lg:col-span-6 space-y-5">
              <SectionHeading
                eyebrow="About the Institute"
                title="Built Like a University Department, Focused on Competitive Outcomes"
                description={`Established in ${INSTITUTE_CONFIG.establishedYear}, ${INSTITUTE_CONFIG.name} rejects overcrowded coaching halls in favour of structured syllabus execution, faculty accountability, and continuous assessment.`}
              />
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Preparing for UPSC, State PSC, SSC, or Banking demands more than lecture hours—it requires disciplined revision cycles, objective feedback on written expression, and a calm library ecosystem. Our curriculum aligns daily teaching with weekly tests and personal mentorship.
              </p>
              <div className="grid grid-cols-2 gap-4 pt-2">
                <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
                  <BookOpenCheck className="h-5 w-5 text-royal-600 mb-2" />
                  <div className="font-display text-sm font-bold text-navy-900">
                    Syllabus-First Calendar
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Day-by-day lecture and test schedule published prior to batch launch.
                  </p>
                </div>
                <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
                  <Users className="h-5 w-5 text-saffron-600 mb-2" />
                  <div className="font-display text-sm font-bold text-navy-900">
                    Personal Mentorship
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Bi-weekly 1-on-1 progress audits covering attendance and mock accuracy.
                  </p>
                </div>
              </div>
              <div className="pt-2">
                <Button asChild variant="outline">
                  <Link href="/about">
                    Read Our Academic Philosophy
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </MotionFadeIn>

            <MotionFadeIn delay={0.08} className="lg:col-span-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-md border border-slate-200 overflow-hidden bg-slate-50 sm:translate-y-4">
                  <div className="aspect-[4/3]">
                    <img
                      src="/images/library-study.svg"
                      alt="Quiet academic reading room and reference library"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="p-4 border-t border-slate-200 bg-white">
                    <div className="font-display text-sm font-bold text-navy-900">
                      24×7 Reading Rooms
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Silent individual study desks &amp; reference library
                    </p>
                  </div>
                </div>

                <div className="rounded-md border border-slate-200 overflow-hidden bg-slate-50">
                  <div className="aspect-[4/3]">
                    <img
                      src="/images/classroom-mentorship.svg"
                      alt="Faculty mentoring small cohort in seminar room"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="p-4 border-t border-slate-200 bg-white">
                    <div className="font-display text-sm font-bold text-navy-900">
                      Interactive Evaluation Clinics
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Live answer-script review &amp; doubt resolution
                    </p>
                  </div>
                </div>
              </div>
            </MotionFadeIn>
          </div>
        </div>
      </section>

      {/* 4. Courses & Programmes Directory */}
      <section className="py-16 sm:py-20 bg-slate-50 border-y border-slate-200">
        <div className="container space-y-10">
          <SectionHeading
            eyebrow="Academic Programmes"
            title="Structured Coaching Tracks Across Major Government Exams"
            description="Select an examination vertical to inspect specialized batches, or explore our flagship integrated cohorts below."
            actionLabel="Browse Full Course Catalog"
            actionHref="/courses"
          />
          <ProgrammesDirectory />
        </div>
      </section>

      {/* 5. Statistics & Institutional Benchmarks */}
      <section className="py-14 bg-navy-900 text-white">
        <div className="container space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-white/10 pb-6">
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.14em] text-saffron-500">
                Institutional Benchmarks (Illustrative Sample Metrics)
              </span>
              <h2 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white">
                Built for Consistency, Scale &amp; Personal Attention
              </h2>
            </div>
            <p className="text-xs text-slate-400 max-w-sm">
              Replaceable configuration figures in <code className="text-slate-200">src/config/site.ts</code>—never inflated with unverified claims.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {INSTITUTE_CONFIG.illustrativeStats.map((stat) => (
              <div
                key={stat.id}
                className="rounded-md border border-white/10 bg-navy-950/60 p-6"
              >
                <div className="font-display text-3xl sm:text-4xl font-bold text-saffron-500 tabular-nums">
                  {stat.value}
                </div>
                <div className="mt-2 font-display text-sm font-semibold text-white">
                  {stat.label}
                </div>
                <p className="mt-1 text-xs text-slate-400">{stat.note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Why Choose Our Institute */}
      <section className="py-16 sm:py-20 bg-white">
        <div className="container space-y-10">
          <SectionHeading
            eyebrow="Academic Standards"
            title="Why Aspirants Choose Our Institute"
            description="Six operational commitments that govern every classroom, test series, and mentorship review."
          />

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {WHY_CHOOSE_PILLARS.map((pillar) => (
              <div
                key={pillar.number}
                className="rounded-md border border-slate-200 bg-white p-6 hover:border-navy-700/40 transition-colors"
              >
                <span className="font-display text-2xl font-bold text-saffron-600 tabular-nums">
                  {pillar.number}
                </span>
                <h3 className="mt-3 font-display text-lg font-bold text-navy-900">
                  {pillar.title}
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  {pillar.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. Distinguished Faculty Highlights */}
      <section className="py-16 sm:py-20 bg-slate-50 border-y border-slate-200">
        <div className="container space-y-10">
          <SectionHeading
            eyebrow="Faculty & Mentors"
            title="Learn from Subject Specialists & Academic Mentors"
            description="Our core faculty teach full modules end-to-end and personally lead post-test answer evaluation."
            actionLabel="Meet All Faculty"
            actionHref="/faculty"
          />

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {featuredFaculty.map((member) => (
              <FacultyCard key={member.id} member={member} />
            ))}
          </div>
        </div>
      </section>

      {/* 8. Student Achievements, Results & Testimonials */}
      <section className="py-16 sm:py-20 bg-white">
        <div className="container space-y-10">
          <SectionHeading
            eyebrow="Results & Aspirant Voices"
            title="Student Achievements & Testimonials"
            description="Illustrative sample aspirant profiles demonstrating how structured answer writing and test diagnostics shape exam readiness."
            actionLabel="View Results & Achievers"
            actionHref="/results"
          />

          <div className="grid gap-6 md:grid-cols-2">
            {ACHIEVEMENTS.map((item) => (
              <AchievementCard key={item.id} item={item} />
            ))}
          </div>
        </div>
      </section>

      {/* 9. Upcoming Events, Announcements & Campus Preview */}
      <section className="py-16 sm:py-20 bg-slate-50 border-y border-slate-200">
        <div className="container space-y-10">
          <div className="grid gap-10 lg:grid-cols-12">
            {/* Left: Upcoming Events */}
            <div className="lg:col-span-7 space-y-6">
              <SectionHeading
                eyebrow="Academic Calendar"
                title="Upcoming Seminars & Screening Tests"
                actionLabel="All Events"
                actionHref="/events"
              />

              <div className="space-y-4">
                {EVENTS.slice(0, 3).map((evt) => (
                  <article
                    key={evt.id}
                    className="rounded-md border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-navy-700/40 transition-colors"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="royal">{evt.category}</Badge>
                        <span className="text-xs font-medium text-slate-500 tabular-nums">
                          {evt.date} • {evt.time}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-navy-900">
                        {evt.title}
                      </h3>
                      <p className="text-xs text-slate-600 flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-saffron-600 shrink-0" />
                        <span>{evt.venue}</span>
                      </p>
                    </div>
                    <Button asChild variant="outline" size="sm" className="shrink-0">
                      <Link href="/events">View Details</Link>
                    </Button>
                  </article>
                ))}
              </div>
            </div>

            {/* Right: Recent Notices + Gallery Preview */}
            <div className="lg:col-span-5 space-y-6">
              <SectionHeading
                eyebrow="Notice Board"
                title="Latest Circulars"
                actionLabel="All Notices"
                actionHref="/news"
              />

              <div className="rounded-md border border-slate-200 bg-white divide-y divide-slate-100">
                {ANNOUNCEMENTS.slice(0, 3).map((notice) => (
                  <Link
                    key={notice.id}
                    href={`/news#${notice.slug}`}
                    className="block p-4 hover:bg-royal-50/50 transition-colors"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span className="font-semibold text-saffron-700">
                        {notice.category}
                      </span>
                      <span className="tabular-nums inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {notice.date}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-navy-900">
                      {notice.title}
                    </div>
                  </Link>
                ))}
              </div>

              <div className="rounded-md border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-display text-sm font-bold text-navy-900">
                    Campus &amp; Library Preview
                  </span>
                  <Link
                    href="/gallery"
                    className="text-xs font-semibold text-royal-600 hover:text-navy-900"
                  >
                    Open Gallery →
                  </Link>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {GALLERY_ITEMS.slice(0, 3).map((g) => (
                    <Link
                      key={g.id}
                      href="/gallery"
                      className="aspect-[4/3] rounded-sm overflow-hidden border border-slate-200 block"
                    >
                      <img
                        src={g.imageSrc}
                        alt={g.title}
                        className="h-full w-full object-cover hover:scale-105 transition-transform"
                      />
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 10. Admission Enquiry Section */}
      <section id="enquiry" className="py-16 sm:py-20 bg-white">
        <div className="container">
          <div className="grid gap-10 lg:grid-cols-12 items-start">
            <div className="lg:col-span-5 space-y-6">
              <SectionHeading
                eyebrow="Admissions Desk"
                title="Plan Your Exam Attempt with Academic Counseling"
                description="Unsure whether to opt for an Integrated Foundation batch, Weekend cohort, or Test Series? Speak directly with our academic counselors."
              />

              <div className="space-y-4 rounded-md border border-slate-200 bg-slate-50 p-6">
                <h3 className="font-display text-base font-bold text-navy-900">
                  What Happens Next?
                </h3>
                <ol className="space-y-3 text-sm text-slate-600">
                  <li className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy-900 text-xs font-bold text-white">
                      1
                    </span>
                    <span>
                      Receive batch brochure, syllabus calendar, and fee installment breakdown.
                    </span>
                  </li>
                  <li className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy-900 text-xs font-bold text-white">
                      2
                    </span>
                    <span>
                      Attend a complimentary diagnostic counseling or sample classroom session.
                    </span>
                  </li>
                  <li className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy-900 text-xs font-bold text-white">
                      3
                    </span>
                    <span>
                      Complete enrolment at your preferred study centre or online desk.
                    </span>
                  </li>
                </ol>

                <div className="pt-3 border-t border-slate-200 flex items-center gap-3 text-sm">
                  <PhoneCall className="h-4 w-4 text-saffron-600 shrink-0" />
                  <div>
                    <span className="text-slate-500">Direct Helpline: </span>
                    <a
                      href={`tel:${INSTITUTE_CONFIG.helplinePhone.replace(/\s+/g, "")}`}
                      className="font-bold text-navy-900 tabular-nums hover:text-royal-600"
                    >
                      {INSTITUTE_CONFIG.helplinePhone}
                    </a>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <EnquiryForm />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
