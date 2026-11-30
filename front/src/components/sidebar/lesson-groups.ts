import type { Conversation } from "../../types/conversation";

export type LessonGroupLabel = "Hoy" | "Ayer" | "Esta semana" | "Anteriores";

export interface LessonGroup {
  label: LessonGroupLabel;
  lessons: Conversation[];
}

const DAY_MS = 86_400_000;

/** Start of the local day, so DST shifts cannot move a lesson to the wrong bucket. */
function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * Turns the flat history into the chronological index the sidebar shows.
 * Pure and injectable `now` so grouping stays deterministic in tests.
 */
export function groupLessons(lessons: Conversation[], now: Date = new Date()): LessonGroup[] {
  const today = startOfDay(now);
  const buckets: Record<LessonGroupLabel, Conversation[]> = {
    Hoy: [],
    Ayer: [],
    "Esta semana": [],
    Anteriores: [],
  };

  for (const lesson of lessons) {
    const stamp = Date.parse(lesson.updatedAt ?? lesson.createdAt);
    const day = Number.isFinite(stamp) ? startOfDay(new Date(stamp)) : today;
    const daysAgo = Math.round((today - day) / DAY_MS);

    if (daysAgo <= 0) buckets.Hoy.push(lesson);
    else if (daysAgo === 1) buckets.Ayer.push(lesson);
    else if (daysAgo < 7) buckets["Esta semana"].push(lesson);
    else buckets.Anteriores.push(lesson);
  }

  return (Object.keys(buckets) as LessonGroupLabel[])
    .filter((label) => buckets[label].length > 0)
    .map((label) => ({ label, lessons: buckets[label] }));
}
