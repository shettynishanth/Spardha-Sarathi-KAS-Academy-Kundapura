import type {
  CrossExamTimetableConflict,
  ExamSubjectDto,
} from "@/lib/services/examination-phase4";
import type { ExamRegistrationDto } from "@/lib/services/examination-registration";

export interface SubjectsSummaryMetrics {
  totalSubjects: number;
  totalMaxMarks: number;
  scheduledDays: number;
  totalScheduledMinutes: number;
  totalScheduledHoursLabel: string;
}

export function computeSubjectsSummary(
  subjects: ExamSubjectDto[]
): SubjectsSummaryMetrics {
  const totalSubjects = subjects.length;
  const totalMaxMarksRaw = subjects.reduce((sum, s) => sum + s.maxMarks, 0);
  const totalMaxMarks = Math.round(totalMaxMarksRaw * 100) / 100;
  const scheduledDays = new Set(subjects.map((s) => s.examDate)).size;
  const totalScheduledMinutes = subjects.reduce(
    (sum, s) => sum + s.durationMinutes,
    0
  );

  const wholeHours = Math.floor(totalScheduledMinutes / 60);
  const remMinutes = totalScheduledMinutes % 60;
  const totalScheduledHoursLabel =
    totalScheduledMinutes === 0
      ? "0 hrs"
      : remMinutes === 0
        ? `${wholeHours} hr${wholeHours === 1 ? "" : "s"}`
        : `${wholeHours}h ${remMinutes}m`;

  return {
    totalSubjects,
    totalMaxMarks,
    scheduledDays,
    totalScheduledMinutes,
    totalScheduledHoursLabel,
  };
}

export function getDisplayOrderedSubjects(
  subjects: ExamSubjectDto[]
): ExamSubjectDto[] {
  return [...subjects].sort((a, b) => {
    if (a.displayOrder !== b.displayOrder) {
      return a.displayOrder - b.displayOrder;
    }
    if (a.examDate !== b.examDate) {
      return a.examDate.localeCompare(b.examDate);
    }
    return a.startTime.localeCompare(b.startTime);
  });
}

export function getChronologicalTimetable(
  subjects: ExamSubjectDto[]
): ExamSubjectDto[] {
  return [...subjects].sort((a, b) => {
    if (a.examDate !== b.examDate) {
      return a.examDate.localeCompare(b.examDate);
    }
    if (a.startTime !== b.startTime) {
      return a.startTime.localeCompare(b.startTime);
    }
    return a.displayOrder - b.displayOrder;
  });
}

export interface TimetableDayGroup {
  examDate: string;
  subjects: ExamSubjectDto[];
}

export function groupTimetableByDate(
  subjects: ExamSubjectDto[]
): TimetableDayGroup[] {
  const sorted = getChronologicalTimetable(subjects);
  const groups = new Map<string, ExamSubjectDto[]>();

  for (const subject of sorted) {
    const existing = groups.get(subject.examDate);
    if (existing) {
      existing.push(subject);
    } else {
      groups.set(subject.examDate, [subject]);
    }
  }

  return Array.from(groups.entries()).map(([examDate, daySubjects]) => ({
    examDate,
    subjects: daySubjects,
  }));
}

export function moveSubjectIdInOrder(
  orderedIds: string[],
  index: number,
  direction: "up" | "down"
): string[] {
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (
    index < 0 ||
    index >= orderedIds.length ||
    targetIndex < 0 ||
    targetIndex >= orderedIds.length
  ) {
    return orderedIds;
  }
  const copy = [...orderedIds];
  const [moved] = copy.splice(index, 1);
  copy.splice(targetIndex, 0, moved);
  return copy;
}

export function indexConflictsBySubjectId(
  conflicts: CrossExamTimetableConflict[]
): Map<string, CrossExamTimetableConflict[]> {
  const map = new Map<string, CrossExamTimetableConflict[]>();
  for (const c of conflicts) {
    if (!c.candidateSubjectId) continue;
    const list = map.get(c.candidateSubjectId);
    if (list) list.push(c);
    else map.set(c.candidateSubjectId, [c]);
  }
  return map;
}

export function formatMinutesAsHoursLabel(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins} min`;
  if (mins === 0) return `${hrs} hr${hrs === 1 ? "" : "s"}`;
  return `${hrs}h ${mins}m`;
}

export function mergeBatchFilterOptions(params: {
  examBatches: Array<{ id: string; code: string; name: string }>;
  registrations: ExamRegistrationDto[];
}): Array<{ id: string; code: string; name: string }> {
  const byId = new Map<string, { id: string; code: string; name: string }>();
  for (const b of params.examBatches) {
    byId.set(b.id, b);
  }
  for (const reg of params.registrations) {
    if (reg.student.batch && !byId.has(reg.student.batch.id)) {
      byId.set(reg.student.batch.id, reg.student.batch);
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.code.localeCompare(b.code));
}
