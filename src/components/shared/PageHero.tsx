import Link from "next/link";
import { ChevronRight } from "lucide-react";

interface PageHeroProps {
  eyebrow: string;
  title: string;
  description: string;
  breadcrumbs: { label: string; href?: string }[];
}

export function PageHero({
  eyebrow,
  title,
  description,
  breadcrumbs,
}: PageHeroProps) {
  return (
    <section className="bg-navy-900 text-white border-b border-navy-800">
      <div className="container py-14 sm:py-16">
        <nav aria-label="Breadcrumb" className="mb-5 flex items-center gap-1.5 text-xs text-slate-300">
          <Link href="/" className="hover:text-white transition-colors">
            Home
          </Link>
          {breadcrumbs.map((crumb) => (
            <span key={crumb.label} className="inline-flex items-center gap-1.5">
              <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
              {crumb.href ? (
                <Link href={crumb.href} className="hover:text-white transition-colors">
                  {crumb.label}
                </Link>
              ) : (
                <span className="text-saffron-500 font-medium">{crumb.label}</span>
              )}
            </span>
          ))}
        </nav>

        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2">
            <span className="h-0.5 w-6 bg-saffron-500" aria-hidden="true" />
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-saffron-500">
              {eyebrow}
            </span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white">
            {title}
          </h1>
          <p className="text-base sm:text-lg text-slate-300 leading-relaxed">
            {description}
          </p>
        </div>
      </div>
    </section>
  );
}
