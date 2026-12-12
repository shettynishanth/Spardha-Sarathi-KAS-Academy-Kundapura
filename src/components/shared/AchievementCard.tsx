import { Award, Quote } from "lucide-react";
import type { AchievementItem } from "@/data/institute";
import { Badge } from "@/components/ui/badge";

interface AchievementCardProps {
  item: AchievementItem;
}

export function AchievementCard({ item }: AchievementCardProps) {
  return (
    <article className="flex flex-col justify-between rounded-md border border-slate-200 bg-white p-6 border-t-4 border-t-gold-500 shadow-sm">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <Badge variant="gold" className="gap-1">
            <Award className="h-3 w-3" />
            {item.rankOrResult}
          </Badge>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            {item.examYear}
          </span>
        </div>

        <h3 className="font-display text-lg font-bold text-navy-900">
          {item.aspirantName}
        </h3>
        <p className="text-xs font-semibold text-royal-600 mt-0.5">
          {item.examName} • {item.programme}
        </p>

        <div className="mt-4 flex gap-2.5 text-sm text-slate-600 leading-relaxed">
          <Quote className="h-4 w-4 text-saffron-500 shrink-0 mt-1" />
          <p className="font-serif italic">{item.quote}</p>
        </div>
      </div>

      <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
        <span>{item.serviceOrPost}</span>
        {item.isIllustrativeSample && (
          <span className="text-[11px] text-slate-400">Sample Profile</span>
        )}
      </div>
    </article>
  );
}
