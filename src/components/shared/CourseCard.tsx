import Link from "next/link";
import { ArrowRight, Calendar, Clock, Monitor } from "lucide-react";
import type { CourseItem } from "@/data/institute";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface CourseCardProps {
  course: CourseItem;
}

export function CourseCard({ course }: CourseCardProps) {
  return (
    <article className="flex flex-col justify-between rounded-md border border-slate-200 bg-white p-6 transition-all hover:border-navy-700/40 hover:shadow-md">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <Badge variant="navyOutline">{course.vertical}</Badge>
          <span className="text-xs font-semibold text-saffron-700 bg-saffron-50 px-2 py-0.5 rounded-sm border border-saffron-600/15">
            {course.mode}
          </span>
        </div>

        <h3 className="font-display text-lg font-bold text-navy-900 leading-snug">
          <Link
            href={`/courses/${course.slug}`}
            className="hover:text-royal-600 transition-colors"
          >
            {course.title}
          </Link>
        </h3>

        <p className="mt-2.5 text-sm text-slate-600 leading-relaxed line-clamp-3">
          {course.summary}
        </p>

        <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs">
          <div className="flex items-center gap-1.5 text-slate-600">
            <Clock className="h-3.5 w-3.5 text-royal-600 shrink-0" />
            <span>{course.duration}</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-600">
            <Calendar className="h-3.5 w-3.5 text-saffron-600 shrink-0" />
            <span className="truncate">{course.nextBatchDate}</span>
          </div>
          <div className="col-span-2 flex items-center gap-1.5 text-slate-600">
            <Monitor className="h-3.5 w-3.5 text-navy-700 shrink-0" />
            <span className="truncate">{course.branchAvailability.join(" • ")}</span>
          </div>
        </dl>
      </div>

      <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
        <div>
          <span className="block text-[11px] uppercase tracking-wider text-slate-400">
            Programme Fee
          </span>
          <span className="text-sm font-bold text-navy-900 tabular-nums">
            {course.feeDisplay}
          </span>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={`/courses/${course.slug}`}>
            Details
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </div>
    </article>
  );
}
