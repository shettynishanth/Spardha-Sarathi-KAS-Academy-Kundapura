import Link from "next/link";
import { GraduationCap, Mail, MapPin, Phone, ArrowUpRight } from "lucide-react";
import { INSTITUTE_CONFIG } from "@/config/site";

export function SiteFooter() {
  const hq = INSTITUTE_CONFIG.branches[0];

  return (
    <footer className="bg-navy-950 text-slate-300 border-t border-navy-800">
      <div className="container py-16">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-12">
          {/* Column 1: Institutional Identity */}
          <div className="lg:col-span-4 space-y-4">
            <Link href="/" className="inline-flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-md bg-navy-900 border border-white/15">
                <GraduationCap className="h-6 w-6 text-saffron-500" />
              </div>
              <div>
                <div className="font-display text-lg font-bold text-white leading-tight">
                  {INSTITUTE_CONFIG.shortName}
                </div>
                <div className="text-[11px] uppercase tracking-[0.12em] text-slate-400">
                  Est. {INSTITUTE_CONFIG.establishedYear} • Multi-Centre Institute
                </div>
              </div>
            </Link>
            <p className="text-sm leading-relaxed text-slate-400 max-w-sm">
              Structured classroom mentorship, disciplined answer-writing evaluation, and integrated test-series preparation for UPSC, State PSC, SSC, Banking, and Defence examinations.
            </p>
            <p className="text-xs text-slate-500 border-l-2 border-saffron-600/70 pl-3 leading-relaxed">
              {INSTITUTE_CONFIG.disclaimerNote}
            </p>
          </div>

          {/* Column 2: Quick Links */}
          <div className="lg:col-span-2 space-y-4">
            <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-white pb-2 border-b border-white/10">
              Institution
            </h3>
            <ul className="space-y-2.5 text-sm">
              {[
                { label: "About Us", href: "/about" },
                { label: "Faculty & Mentors", href: "/faculty" },
                { label: "Admissions 2026–27", href: "/admissions" },
                { label: "Results & Achievers", href: "/results" },
                { label: "News & Notices", href: "/news" },
                { label: "Seminars & Events", href: "/events" },
                { label: "Campus Gallery", href: "/gallery" },
              ].map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="hover:text-white transition-colors inline-flex items-center gap-1"
                  >
                    <span>{link.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Programmes */}
          <div className="lg:col-span-3 space-y-4">
            <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-white pb-2 border-b border-white/10">
              Exam Programmes
            </h3>
            <ul className="space-y-2.5 text-sm">
              {[
                {
                  label: "UPSC CSE GS Integrated",
                  href: "/courses/upsc-cse-gs-prelims-cum-mains-integrated",
                },
                {
                  label: "State PSC Foundation",
                  href: "/courses/state-psc-integrated-foundation",
                },
                {
                  label: "SSC CGL & CHSL Comprehensive",
                  href: "/courses/ssc-cgl-chsl-comprehensive-batch",
                },
                {
                  label: "Banking IBPS / SBI PO",
                  href: "/courses/banking-ibps-sbi-po-clerk-batch",
                },
                {
                  label: "UPSC Prelims & CSAT Test Series",
                  href: "/courses/upsc-prelims-csat-test-series",
                },
                {
                  label: "Defence CDS / NDA / AFCAT",
                  href: "/courses/defence-cds-nda-foundation",
                },
              ].map((course) => (
                <li key={course.href}>
                  <Link
                    href={course.href}
                    className="hover:text-white transition-colors inline-flex items-center gap-1 group"
                  >
                    <span>{course.label}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 text-saffron-500 transition-opacity" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4: Contact Us */}
          <div className="lg:col-span-3 space-y-4">
            <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-white pb-2 border-b border-white/10">
              Headquarters &amp; Helpline
            </h3>
            <div className="space-y-3 text-sm">
              <div className="flex items-start gap-2.5">
                <MapPin className="h-4 w-4 text-saffron-500 shrink-0 mt-0.5" />
                <span className="text-slate-300 leading-relaxed">{hq.address}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 text-saffron-500 shrink-0" />
                <a
                  href={`tel:${hq.phone.replace(/\s+/g, "")}`}
                  className="hover:text-white tabular-nums"
                >
                  {hq.phone}
                </a>
              </div>
              <div className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 text-saffron-500 shrink-0" />
                <a
                  href={`mailto:${INSTITUTE_CONFIG.admissionsEmail}`}
                  className="hover:text-white break-all"
                >
                  {INSTITUTE_CONFIG.admissionsEmail}
                </a>
              </div>
              <div className="pt-2">
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-saffron-500 hover:text-saffron-100"
                >
                  View All {INSTITUTE_CONFIG.branches.length} Study Centres →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Legal Strip */}
      <div className="border-t border-white/10 bg-black/25">
        <div className="container flex flex-col gap-3 py-5 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {INSTITUTE_CONFIG.name}. All rights reserved.
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/admissions" className="hover:text-white transition-colors">
              Admission Policy
            </Link>
            <Link href="/contact" className="hover:text-white transition-colors">
              Student Grievance Desk
            </Link>
            <a
              href={`mailto:${INSTITUTE_CONFIG.grievanceEmail}`}
              className="hover:text-white transition-colors"
            >
              {INSTITUTE_CONFIG.grievanceEmail}
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
