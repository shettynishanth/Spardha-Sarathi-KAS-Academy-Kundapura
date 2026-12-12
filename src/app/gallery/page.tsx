import type { Metadata } from "next";
import { PageHero } from "@/components/shared/PageHero";
import { GalleryFilterGrid } from "@/components/shared/GalleryFilterGrid";

export const metadata: Metadata = {
  title: "Campus Gallery",
  description:
    "Explore our tiered lecture theatres, 24x7 academic reading rooms, reference libraries, and mentorship clinics.",
};

export default function GalleryPage() {
  return (
    <>
      <PageHero
        eyebrow="Campus & Infrastructure"
        title="Campus Gallery"
        description="Inspect our study centres, quiet reading halls, and seminar spaces built for focused competitive-exam preparation."
        breadcrumbs={[{ label: "Gallery" }]}
      />

      <section className="py-16 bg-slate-50">
        <div className="container">
          <GalleryFilterGrid />
        </div>
      </section>
    </>
  );
}
