import { Badge } from "@/components/ui/badge";
import type { AttendanceStatusType } from "@/lib/validations/stage4c";

const STATUS_STYLE: Record<
  AttendanceStatusType,
  { label: string; className: string }
> = {
  PRESENT: {
    label: "Present",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  LATE: {
    label: "Late",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  ABSENT: {
    label: "Absent",
    className: "border-red-200 bg-red-50 text-red-700",
  },
  ON_LEAVE: {
    label: "On Leave",
    className: "border-slate-300 bg-slate-100 text-slate-700",
  },
};

export function AttendanceStatusBadge({
  status,
}: {
  status: AttendanceStatusType;
}) {
  const cfg = STATUS_STYLE[status] ?? {
    label: status,
    className: "border-slate-200 bg-slate-100 text-slate-700",
  };
  return (
    <Badge variant="neutral" className={cfg.className}>
      {cfg.label}
    </Badge>
  );
}
