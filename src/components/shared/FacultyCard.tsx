import { Award, BookOpen } from "lucide-react";
import type { FacultyMember } from "@/data/institute";
import { Badge } from "@/components/ui/badge";

interface FacultyCardProps {
  member: FacultyMember;
}

function getInitials(name: string) {
  return name
    .replace(/^(Dr\.|Prof\.|Col\.)\s*/i, "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function FacultyCard({ member }: FacultyCardProps) {
  return (
    <article className="flex flex-col justify-between rounded-md border border-slate-200 bg-white p-6 transition-all hover:border-navy-700/40 hover:shadow-md">
      <div>
        <div className="flex items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-navy-900 text-white font-display text-lg font-bold border-b-2 border-saffron-600">
            {getInitials(member.name)}
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base font-bold text-navy-900 leading-snug">
              {member.name}
            </h3>
            <p className="mt-0.5 text-xs font-semibold text-royal-600">
              {member.designation}
            </p>
            <p className="mt-1 text-xs text-slate-500">{member.qualifications}</p>
          </div>
        </div>

        <p className="mt-4 text-sm text-slate-600 leading-relaxed">{member.bio}</p>
      </div>

      <div className="mt-5 pt-4 border-t border-slate-100 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {member.subjects.map((subj) => (
            <Badge key={subj} variant="neutral" className="font-normal">
              {subj}
            </Badge>
          ))}
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5 text-navy-700" />
            {member.department}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-navy-900 tabular-nums">
            <Award className="h-3.5 w-3.5 text-saffron-600" />
            {member.experienceYears}+ Yrs Exp.
          </span>
        </div>
      </div>
    </article>
  );
}
