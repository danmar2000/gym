// Pure derivations from AppState -> engine inputs and view data.

import { fatigueSignal, nextTemplateId, slotsForMode, weekStart, type ExerciseOutcome, type WorkoutMode } from '../engine/plan';
import { recommend, sessionWeight } from '../engine/progression';
import { repPRs, type LiftSet } from '../engine/strength';
import type { ExerciseDef, Muscle, Recommendation, Slot, Template, TrackSession } from '../engine/types';
import { LIFT_NAMES } from './defaults';
import { trackId, type AppState, type ExerciseLog, type WorkoutLog } from './model';

export const doneWorkouts = (st: AppState) =>
  st.workouts.filter((w) => w.status === 'done').sort((a, b) => a.date.localeCompare(b.date));

export const activeWorkout = (st: AppState): WorkoutLog | undefined =>
  st.active ? st.workouts.find((w) => w.id === st.active!.workoutId && w.status === 'active') : undefined;

export function incrementFor(st: AppState, ex: ExerciseDef): number {
  return ex.increment ?? st.settings.increments[ex.equipment] ?? 2.5;
}

export function trackSessions(st: AppState, tid: string): TrackSession[] {
  const out: TrackSession[] = [];
  for (const w of doneWorkouts(st)) {
    for (const e of w.exercises) {
      if (e.trackId !== tid || e.skipped) continue;
      out.push({ date: w.date, workoutName: w.templateName, sets: e.sets, pain: e.pain, badForm: e.badForm, deload: w.lighter });
    }
  }
  return out;
}

export function lastLiftDate(st: AppState, lift: string): string | undefined {
  let last: string | undefined;
  for (const w of doneWorkouts(st)) {
    for (const e of w.exercises) {
      if (e.sets.length && st.exercises[e.exerciseId]?.lift === lift && (!last || w.date > last)) last = w.date;
    }
  }
  return last;
}

export function recommendFor(st: AppState, tpl: Template, slot: Slot, now: Date, lighter = false): Recommendation {
  const exercise = st.exercises[slot.exerciseId];
  const tid = trackId(tpl.id, slot.exerciseId);
  const cfg = st.tracks[tid] ?? {};
  return recommend({
    exercise,
    slot,
    increment: incrementFor(st, exercise),
    sessions: trackSessions(st, tid),
    initial: cfg.initialWeight != null ? { weight: cfg.initialWeight, reps: cfg.initialReps, source: cfg.source } : undefined,
    override: cfg.override,
    lastLiftDate: lastLiftDate(st, exercise.lift),
    now,
    rules: st.settings.progression,
    lighter,
  });
}

/** Most recent performed session of a track, for "previous performance". */
export function previousPerformance(st: AppState, tid: string): { date: string; sets: { weight: number; reps: number }[] } | undefined {
  const sessions = trackSessions(st, tid).filter((s) => s.sets.length);
  const last = sessions[sessions.length - 1];
  return last ? { date: last.date, sets: last.sets } : undefined;
}

export function nextTemplate(st: AppState): Template | undefined {
  const id = nextTemplateId(st.templates, doneWorkouts(st).map((w) => ({ templateId: w.templateId, date: w.date })));
  return st.templates.find((t) => t.id === id);
}

export function plannedSlots(tpl: Template, mode: WorkoutMode): Slot[] {
  return slotsForMode(tpl.slots, mode);
}

export function liftSets(st: AppState, lift: string): LiftSet[] {
  const out: LiftSet[] = [];
  for (const w of doneWorkouts(st)) {
    for (const e of w.exercises) {
      const ex = st.exercises[e.exerciseId];
      if (!ex || ex.lift !== lift) continue;
      for (const s of e.sets) out.push({ date: w.date, weight: s.weight, reps: s.reps, rir: s.rir, bodyWeight: w.bodyWeight, loadType: ex.loadType });
    }
  }
  return out;
}

export interface LiftInfo { lift: string; name: string; loadType: ExerciseDef['loadType']; category: ExerciseDef['category'] }

export function lifts(st: AppState): LiftInfo[] {
  const seen = new Map<string, LiftInfo>();
  for (const t of st.templates) {
    for (const s of t.slots) {
      const ex = st.exercises[s.exerciseId];
      if (ex && !seen.has(ex.lift)) seen.set(ex.lift, { lift: ex.lift, name: liftName(st, ex.lift), loadType: ex.loadType, category: ex.category });
    }
  }
  for (const ex of Object.values(st.exercises)) {
    if (!seen.has(ex.lift)) seen.set(ex.lift, { lift: ex.lift, name: liftName(st, ex.lift), loadType: ex.loadType, category: ex.category });
  }
  return [...seen.values()];
}

export function liftName(st: AppState, lift: string): string {
  if (LIFT_NAMES[lift]) return LIFT_NAMES[lift];
  return Object.values(st.exercises).find((e) => e.lift === lift)?.name ?? lift;
}

export function liftLoadType(st: AppState, lift: string): ExerciseDef['loadType'] {
  return Object.values(st.exercises).find((e) => e.lift === lift)?.loadType ?? 'external';
}

export function fatigue(st: AppState, now: Date) {
  const outcomes: ExerciseOutcome[] = [];
  for (const w of doneWorkouts(st)) {
    if (w.lighter) continue;
    for (const e of w.exercises) {
      if (e.skipped || !e.sets.length) continue;
      const W = sessionWeight(e.sets);
      const miss = e.sets.some((s) => s.weight >= W && s.reps < e.slot.repMin);
      outcomes.push({ date: w.date, miss, pain: e.pain, failureSets: e.sets.filter((s) => s.rir === 0).length });
    }
  }
  return fatigueSignal(outcomes, now);
}

export function workoutsInWeek(st: AppState, now: Date): number {
  const ws = weekStart(now).getTime();
  return doneWorkouts(st).filter((w) => new Date(w.date).getTime() >= ws).length;
}

/** Workouts per week for the last n weeks, oldest first. */
export function weeklyCounts(st: AppState, now: Date, n: number): { start: Date; count: number }[] {
  const cur = weekStart(now);
  const out: { start: Date; count: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const start = new Date(cur);
    start.setDate(start.getDate() - i * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    const count = doneWorkouts(st).filter((w) => {
      const t = new Date(w.date).getTime();
      return t >= start.getTime() && t < end.getTime();
    }).length;
    out.push({ start, count });
  }
  return out;
}

export function muscleSets(st: AppState, since: Date): Record<Muscle, number> {
  const out = {} as Record<Muscle, number>;
  for (const w of doneWorkouts(st)) {
    if (new Date(w.date) < since) continue;
    for (const e of w.exercises) {
      const ex = st.exercises[e.exerciseId];
      if (!ex) continue;
      // Primary muscle counts a full set, secondary muscles half.
      ex.muscles.forEach((m, i) => (out[m] = (out[m] ?? 0) + e.sets.length * (i === 0 ? 1 : 0.5)));
    }
  }
  return out;
}

export interface PrRow { date: string; lift: string; name: string; weight: number; reps: number; loadType: ExerciseDef['loadType'] }

export function recentPRs(st: AppState, sinceDays: number, now: Date): PrRow[] {
  const since = new Date(now.getTime() - sinceDays * 86_400_000).toISOString();
  const rows: PrRow[] = [];
  for (const l of lifts(st)) {
    for (const p of repPRs(liftSets(st, l.lift))) {
      if (p.date >= since) rows.push({ date: p.date, lift: l.lift, name: l.name, weight: p.weight, reps: p.reps, loadType: l.loadType });
    }
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

/** PRs set within one workout (for the completion summary). */
export function prsInWorkout(st: AppState, w: WorkoutLog): PrRow[] {
  const day = w.date.slice(0, 10);
  const liftsHere = new Set(w.exercises.map((e) => st.exercises[e.exerciseId]?.lift).filter(Boolean) as string[]);
  const rows: PrRow[] = [];
  for (const lift of liftsHere) {
    for (const p of repPRs(liftSets(st, lift))) {
      if (p.date.slice(0, 10) === day) rows.push({ date: p.date, lift, name: liftName(st, lift), weight: p.weight, reps: p.reps, loadType: liftLoadType(st, lift) });
    }
  }
  return rows;
}

export function newExerciseLog(tpl: Template, slot: Slot, rec: Recommendation, skipped: boolean): ExerciseLog {
  return {
    trackId: trackId(tpl.id, slot.exerciseId),
    exerciseId: slot.exerciseId,
    slot: { ...slot },
    recommended: { weight: rec.weight, targetReps: rec.targetReps, action: rec.action, reason: rec.reason },
    sets: [],
    skipped: skipped || undefined,
  };
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
