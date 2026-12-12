import type { Metadata } from "next";
import { CheckCircle2, FileText, GraduationCap, Wallet } from "lucide-react";
import { INSTITUTE_CONFIG } from "@/config/site";
import { PageHero } from "@/components/shared/PageHero";
import { SectionHeading } from "@/components/shared/SectionHeading";
import { EnquiryForm } from "@/components/forms/EnquiryForm";

export const metadata: Metadata = {
  title: "Admissions 2026–27",
  description:
    "Admission steps, required KYC documents, fee installment policy, and online enquiry desk for upcoming batches.",
};

export default function AdmissionsPage() {
  return (
    <>
      <PageHero
        eyebrow={INSTITUTE_CONFIG.admissionCycleLabel}
        title="Admissions Process & Counseling Desk"
        description="Transparent admission workflow across offline, hybrid, and online cohorts with merit scholarship opportunities and structured installment plans."
        breadcrumbs={[{ label: "Admissions" }]}
      />

      <section className="py-16 bg-white">
        <div className="container space-y-12">
          <SectionHeading
            eyebrow="4-Step Enrolment"
            title="How to Join a Batch"
          />

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "Step 01",
                icon: GraduationCap,
                title: "Academic Counseling",
                desc: "Submit the enquiry form or visit a campus desk to align your target exam, attempt year, and batch timing.",
              },
              {
                step: "Step 02",
                icon: FileText,
                title: "Scholarship / Baseline Check",
                desc: "Optionally appear for our diagnostic screening test to unlock merit fee waivers up to 50%.",
              },
              {
                step: "Step 03",
                icon: CheckCircle2,
                title: "Document Verification",
                desc: "Provide 2 passport photographs, government photo ID, and latest academic mark sheet/degree proof.",
              },
              {
                step: "Step 04",
                icon: Wallet,
                title: "Fee & Batch Allotment",
                desc: "Choose lump-sum or installment schedules, receive an official receipt, and collect your study kit.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-md border border-slate-200 bg-slate-50 p-6 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-saffron-700">
                    {item.step}
                  </span>
                  <item.icon className="h-5 w-5 text-royal-600" />
                </div>
                <h3 className="font-display text-base font-bold text-navy-900">
                  {item.title}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="enquiry"
        className="py-16 bg-slate-50 border-t border-slate-200"
      >
        <div className="container grid gap-10 lg:grid-cols-12 items-start">
          <div className="lg:col-span-5 space-y-6">
            <SectionHeading
              eyebrow="Checklist & Policies"
              title="Documents & Fee Policy"
            />
            <div className="rounded-md border border-slate-200 bg-white p-6 space-y-4">
              <h3 className="font-display text-base font-bold text-navy-900">
                Required Documents at Admission
              </h3>
              <ul className="space-y-2.5 text-sm text-slate-600">
                {[
                  "2 recent passport-size colour photographs",
                  "Valid Government Photo ID (masked/verified at desk)",
                  "10th / 12th / Graduation mark sheet copy",
                  "Category / Merit Scholarship certificate (if applicable)",
                ].map((doc) => (
                  <li key={doc} className="flex items-start gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-royal-600 shrink-0 mt-0.5" />
                    <span>{doc}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-md border border-slate-200 bg-white p-6 space-y-2">
              <h3 className="font-display text-base font-bold text-navy-900">
                Payment Modes &amp; Installments
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Fees may be paid via UPI, NEFT/RTGS, Debit/Credit Card, or Demand Draft. Every payment is backed by a sequential institute receipt. Installment schedules are available for Foundation courses.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7">
            <EnquiryForm heading="Submit Admission Application Enquiry" />
          </div>
        </div>
      </section>
    </>
  );
}
