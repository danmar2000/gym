// Rotation, workout modes, fatigue detection and duration estimates.

import type { ExerciseDef, Slot, Template } from './types';

export type WorkoutMode = 'full' | 'short' | 'minimum';

export const MODE_SLOTS: Record<WorkoutMode, number> = { full: 3, short: 2, minimum: 1 };

/** Slots performed in a mode. Full includes every slot even if a template has more than three. */
export function slotsForMode<T>(slots: T[], mode: WorkoutMode): T[] {
  return mode === 'full' ? slots : slots.slice(0, MODE_SLOTS[mode]);
}

/**
 * The rotation is driven by the last completed workout, not the calendar:
 * a missed day leaves the next workout unchanged.
 */
export function nextTemplateId(templates: Template[], completed: { templateId: string; date: string }[]): string | undefined {
  if (!templates.length) return undefined;
  const last = [...completed].sort((a, b) => a.date.localeCompare(b.date)).pop();
  if (!last) return templates[0].id;
  const i = templates.findIndex((t) => t.id === last.templateId);
  return templates[(i + 1) % templates.length].id; // unknown template -> index 0
}

export interface ExerciseOutcome { date: string; miss: boolean; pain?: boolean; failureSets: number }

/**
 * Accumulated fatigue: several missed sessions (or pain) across all lifts in the
 * last 14 days suggests a lighter session. Deterministic and explained.
 */
export function fatigueSignal(outcomes: ExerciseOutcome[], now: Date): { suggest: boolean; reason?: string } {
  const since = new Date(now.getTime() - 14 * 86_400_000).toISOString();
  const recent = outcomes.filter((o) => o.date >= since).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 9);
  if (recent.length < 3) return { suggest: false };
  const misses = recent.filter((o) => o.miss).length;
  const pains = recent.filter((o) => o.pain).length;
  const failures = recent.reduce((a, o) => a + o.failureSets, 0);
  if (misses >= 3) return { suggest: true, reason: `You missed rep targets on ${misses} of your last ${recent.length} exercises.` };
  if (pains >= 2) return { suggest: true, reason: `Pain was reported ${pains} times in the last two weeks.` };
  if (failures >= 8) return { suggest: true, reason: `${failures} recent sets were taken to failure (0 RIR).` };
  return { suggest: false };
}

/** Minutes, including a short warm-up for compound lifts. */
export function estimateMinutes(slots: Slot[], exercises: Record<string, ExerciseDef>): number {
  let sec = 0;
  for (const s of slots) {
    const ex = exercises[s.exerciseId];
    sec += ex?.category === 'compound' ? 240 : 60; // warm-up / setup
    sec += s.sets * 40 + Math.max(0, s.sets - 1) * s.restSec;
    sec += 60; // transition
  }
  return Math.round(sec / 60);
}

/** Monday-based ISO date of the week start. */
export function weekStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - day);
  return x;
}
