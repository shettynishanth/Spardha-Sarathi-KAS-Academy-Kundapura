import type { Metadata } from "next";
import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { INSTITUTE_CONFIG } from "@/config/site";
import { PageHero } from "@/components/shared/PageHero";
import { SectionHeading } from "@/components/shared/SectionHeading";
import { Badge } from "@/components/ui/badge";
import { EnquiryForm } from "@/components/forms/EnquiryForm";

export const metadata: Metadata = {
  title: "Contact Us",
  description:
    "Study centre addresses, admissions helpline, office hours, and general enquiry form.",
};

export default function ContactPage() {
  return (
    <>
      <PageHero
        eyebrow="Reach Our Centres"
        title="Contact Us & Study Centres"
        description="Visit our campus counseling desks or send us a message regarding admissions, batch transfers, or open seminars."
        breadcrumbs={[{ label: "Contact Us" }]}
      />

      <section className="py-16 bg-white">
        <div className="container space-y-12">
          <SectionHeading
            eyebrow="Campus Locations"
            title="Active Study Centres"
            description="Walk in during office hours for syllabus booklets and batch counseling."
          />

          <div className="grid gap-6 md:grid-cols-3">
            {INSTITUTE_CONFIG.branches.map((branch) => (
              <div
                key={branch.id}
                className="rounded-md border border-slate-200 bg-slate-50 p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-royal-600">
                    {branch.city}
                  </span>
                  {branch.isHeadquarters && (
                    <Badge variant="saffron">Headquarters</Badge>
                  )}
                </div>

                <h3 className="font-display text-lg font-bold text-navy-900">
                  {branch.name}
                </h3>

                <div className="space-y-3 text-sm text-slate-600">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="h-4 w-4 text-saffron-600 shrink-0 mt-1" />
                    <span>{branch.address}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Phone className="h-4 w-4 text-royal-600 shrink-0" />
                    <a
                      href={`tel:${branch.phone.replace(/\s+/g, "")}`}
                      className="font-medium text-navy-900 tabular-nums hover:text-royal-600"
                    >
                      {branch.phone}
                    </a>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Mail className="h-4 w-4 text-navy-700 shrink-0" />
                    <a
                      href={`mailto:${branch.email}`}
                      className="hover:text-royal-600 break-all"
                    >
                      {branch.email}
                    </a>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Clock className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                    <span className="text-xs">{branch.timings}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 bg-slate-50 border-t border-slate-200">
        <div className="container max-w-4xl">
          <EnquiryForm heading="Send a Message to Our Admissions & Support Desk" />
        </div>
      </section>
    </>
  );
}
