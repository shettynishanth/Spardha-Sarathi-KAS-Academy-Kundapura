import { Badge } from "@/components/ui/badge";
import {
  EXAM_RESULT_STATUS_LABELS,
  EXAM_TYPE_LABELS,
  type ExamResultStatusValue,
  type ExamTypeValue,
} from "@/lib/validations/stage4d";

export function ExamActiveBadge({ isActive }: { isActive: boolean }) {
  return (
    <Badge variant={isActive ? "royal" : "neutral"}>
      {isActive ? "ACTIVE" : "INACTIVE"}
    </Badge>
  );
}

export function ExamTypeBadge({ examType }: { examType: ExamTypeValue }) {
  return (
    <Badge variant="navyOutline">
      {EXAM_TYPE_LABELS[examType] ?? examType}
    </Badge>
  );
}

export function ExamResultStatusBadge({
  status,
}: {
  status: ExamResultStatusValue;
}) {
  let variant: "default" | "navyOutline" | "saffron" | "royal" | "gold" | "neutral" =
    "neutral";
  if (status === "PUBLISHED") variant = "royal";
  else if (status === "APPROVED") variant = "default";
  else if (status === "UNDER_REVIEW" || status === "MARKS_SUBMITTED") {
    variant = "gold";
  } else if (status === "RETURNED_FOR_CORRECTION") {
    variant = "saffron";
  }

  return (
    <Badge variant={variant}>
      {EXAM_RESULT_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}
