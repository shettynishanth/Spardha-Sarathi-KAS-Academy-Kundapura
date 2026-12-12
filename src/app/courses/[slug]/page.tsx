import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  GraduationCap,
  MapPin,
  Monitor,
} from "lucide-react";
import { COURSES } from "@/data/institute";
import { PageHero } from "@/components/shared/PageHero";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EnquiryForm } from "@/components/forms/EnquiryForm";

interface CourseDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return COURSES.map((course) => ({ slug: course.slug }));
}

export async function generateMetadata({
  params,
}: CourseDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const course = COURSES.find((c) => c.slug === slug);
  if (!course) {
    return { title: "Course Not Found" };
  }
  return {
    title: course.title,
    description: course.summary,
  };
}

export default async function CourseDetailPage({ params }: CourseDetailPageProps) {
  const { slug } = await params;
  const course = COURSES.find((c) => c.slug === slug);

  if (!course) {
    notFound();
  }

  const defaultTargetExam =
    course.vertical === "UPSC CSE" ||
    course.vertical === "State PSC" ||
    course.vertical === "SSC & Railways" ||
    course.vertical === "Banking & Insurance" ||
    course.vertical === "Defence"
      ? course.vertical
      : "UPSC CSE";

  return (
    <>
      <PageHero
        eyebrow={`${course.vertical} • ${course.code}`}
        title={course.title}
        description={course.summary}
        breadcrumbs={[
          { label: "Courses", href: "/courses" },
          { label: course.title },
        ]}
      />

      <section className="py-14 bg-white">
        <div className="container">
          <div className="mb-8">
            <Link
              href="/courses"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-royal-600 hover:text-navy-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to All Courses
            </Link>
          </div>

          <div className="grid gap-10 lg:grid-cols-12 items-start">
            {/* Left Main Content */}
            <div className="lg:col-span-7 space-y-10">
              <div className="space-y-4">
                <h2 className="font-display text-2xl font-bold text-navy-900">
                  Programme Highlights
                </h2>
                <ul className="space-y-3">
                  {course.highlights.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-3 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-navy-900"
                    >
                      <CheckCircle2 className="h-5 w-5 text-saffron-600 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-4">
                <h2 className="font-display text-2xl font-bold text-navy-900">
                  Structured Syllabus Breakdown
                </h2>
                <div className="space-y-4">
                  {course.syllabusModules.map((mod) => (
                    <div
                      key={mod.moduleTitle}
                      className="rounded-md border border-slate-200 bg-white p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <h3 className="font-display text-base font-bold text-navy-900">
                          {mod.moduleTitle}
                        </h3>
                        <Badge variant="royal" className="tabular-nums">
                          {mod.hours} Hours
                        </Badge>
                      </div>
                      <ul className="grid sm:grid-cols-2 gap-2 text-sm text-slate-600">
                        {mod.topics.map((topic) => (
                          <li key={topic} className="flex items-start gap-2">
                            <span className="mt-2 h-1.5 w-1.5 rounded-full bg-saffron-600 shrink-0" />
                            <span>{topic}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Sticky Batch Summary + Enquiry */}
            <aside className="lg:col-span-5 space-y-6">
              <div className="rounded-md border border-slate-200 bg-navy-900 text-white p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-white/15 pb-4">
                  <span className="text-xs font-bold uppercase tracking-wider text-saffron-500">
                    Batch Overview
                  </span>
                  <Badge variant="saffron">{course.mode}</Badge>
                </div>

                <dl className="space-y-3.5 text-sm">
                  <div className="flex items-start gap-3">
                    <Clock className="h-4 w-4 text-saffron-500 shrink-0 mt-0.5" />
                    <div>
                      <dt className="text-xs text-slate-400">Duration</dt>
                      <dd className="font-semibold text-white">{course.duration}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Calendar className="h-4 w-4 text-saffron-500 shrink-0 mt-0.5" />
                    <div>
                      <dt className="text-xs text-slate-400">Next Batch Commencement</dt>
                      <dd className="font-semibold text-white tabular-nums">
                        {course.nextBatchDate}
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Monitor className="h-4 w-4 text-saffron-500 shrink-0 mt-0.5" />
                    <div>
                      <dt className="text-xs text-slate-400">Batch Timings</dt>
                      <dd className="font-medium text-slate-200">{course.batchTiming}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <MapPin className="h-4 w-4 text-saffron-500 shrink-0 mt-0.5" />
                    <div>
                      <dt className="text-xs text-slate-400">Available At</dt>
                      <dd className="font-medium text-slate-200">
                        {course.branchAvailability.join(", ")}
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <GraduationCap className="h-4 w-4 text-saffron-500 shrink-0 mt-0.5" />
                    <div>
                      <dt className="text-xs text-slate-400">Eligibility</dt>
                      <dd className="font-medium text-slate-200">{course.eligibility}</dd>
                    </div>
                  </div>
                </dl>

                <div className="border-t border-white/15 pt-4">
                  <div className="text-xs text-slate-400">Programme Fee</div>
                  <div className="font-display text-2xl font-bold text-white tabular-nums mt-0.5">
                    {course.feeDisplay}
                  </div>
                </div>

                <Button asChild variant="accent" size="lg" className="w-full">
                  <a href="#course-enquiry">Enquire for This Batch</a>
                </Button>
              </div>

              <div id="course-enquiry">
                <EnquiryForm
                  defaultExam={defaultTargetExam}
                  heading={`Enquire About ${course.code}`}
                />
              </div>
            </aside>
          </div>
        </div>
      </section>
    </>
  );
}
