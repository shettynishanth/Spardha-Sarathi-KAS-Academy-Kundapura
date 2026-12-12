import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface SectionHeadingProps {
  eyebrow?: string;
  title: string;
  description?: string;
  align?: "left" | "center";
  actionLabel?: string;
  actionHref?: string;
  dark?: boolean;
  className?: string;
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = "left",
  actionLabel,
  actionHref,
  dark = false,
  className,
}: SectionHeadingProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4",
        align === "center"
          ? "items-center text-center max-w-2xl mx-auto"
          : "md:flex-row md:items-end md:justify-between",
        className
      )}
    >
      <div className={cn("space-y-2", align === "left" && "max-w-2xl")}>
        {eyebrow && (
          <div className="inline-flex items-center gap-2">
            <span className="h-0.5 w-6 bg-saffron-600" aria-hidden="true" />
            <span
              className={cn(
                "text-xs font-bold uppercase tracking-[0.14em]",
                dark ? "text-saffron-500" : "text-saffron-700"
              )}
            >
              {eyebrow}
            </span>
          </div>
        )}
        <h2
          className={cn(
            "font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight",
            dark ? "text-white" : "text-navy-900"
          )}
        >
          {title}
        </h2>
        {description && (
          <p
            className={cn(
              "text-sm sm:text-base leading-relaxed",
              dark ? "text-slate-300" : "text-slate-600"
            )}
          >
            {description}
          </p>
        )}
      </div>

      {actionLabel && actionHref && (
        <Link
          href={actionHref}
          className={cn(
            "inline-flex items-center gap-1.5 text-sm font-semibold shrink-0 transition-colors group",
            dark
              ? "text-white hover:text-saffron-500"
              : "text-royal-600 hover:text-navy-900"
          )}
        >
          <span>{actionLabel}</span>
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  );
}
