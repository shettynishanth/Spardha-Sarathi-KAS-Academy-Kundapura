import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PageHero } from "@/components/shared/PageHero";
import { CourseCatalogFilter } from "@/components/shared/CourseCatalogFilter";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Courses & Coaching Programmes",
  description:
    "Explore UPSC CSE, State PSC, SSC CGL, Banking PO, and Defence coaching programmes across offline, hybrid, and live online modes.",
};

export default function CoursesPage() {
  return (
    <>
      <PageHero
        eyebrow="Academic Catalog"
        title="Coaching Programmes & Test Series"
        description="Filter by examination track, delivery mode, or keyword to inspect syllabus coverage, batch dates, and fee structures."
        breadcrumbs={[{ label: "Courses" }]}
      />

      <section className="py-16 bg-slate-50">
        <div className="container">
          <CourseCatalogFilter />
        </div>
      </section>

      <section className="py-12 bg-white border-t border-slate-200">
        <div className="container flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-navy-900">
              Need help choosing between Foundation and Test Series batches?
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Our academic counselors review your graduation timeline and attempt year before recommending a track.
            </p>
          </div>
          <Button asChild variant="accent" className="shrink-0">
            <Link href="/admissions#enquiry">
              Request Counseling <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </section>
    </>
  );
}
