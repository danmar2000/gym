// Strength estimation, personal records and goal tracking.
// Estimated values (e1RM) and verified records (sets actually lifted) are kept separate.

import type { LoadType } from './types';
import { daysBetween, roundNearest } from './progression';

export interface LiftSet {
  date: string;
  weight: number; // as logged (added load for bodyweight lifts)
  reps: number;
  rir?: number | null;
  bodyWeight: number;
  loadType: LoadType;
}

/** Total load moved: bodyweight lifts include body weight. */
export const totalLoad = (s: Pick<LiftSet, 'weight' | 'bodyWeight' | 'loadType'>) =>
  s.loadType === 'bodyweight' ? s.bodyWeight + s.weight : s.weight;

const MAX_EST_REPS = 12;

/** Epley estimate. Reps in reserve (capped at 3) count as reps the lifter could have done. */
export function e1rm(load: number, reps: number, rir?: number | null): number | null {
  if (reps < 1 || reps > MAX_EST_REPS || load <= 0) return null;
  const r = reps + Math.min(Math.max(rir ?? 0, 0), 3);
  if (r <= 1) return load;
  return load * (1 + r / 30);
}

/** Load that should be liftable for `reps`, given an e1RM. */
export const loadForReps = (oneRm: number, reps: number) => (reps <= 1 ? oneRm : oneRm / (1 + reps / 30));

export interface SeriesPoint { date: string; value: number }

/** Best e1RM (total load) per day. */
export function e1rmSeries(sets: LiftSet[]): SeriesPoint[] {
  const byDay = new Map<string, number>();
  for (const s of sets) {
    const e = e1rm(totalLoad(s), s.reps, s.rir);
    if (e == null) continue;
    const d = s.date.slice(0, 10);
    byDay.set(d, Math.max(byDay.get(d) ?? 0, e));
  }
  return [...byDay].sort((a, b) => a[0].localeCompare(b[0])).map(([date, value]) => ({ date, value }));
}

export interface PrEvent { date: string; weight: number; reps: number; kind: 'rep' }

/**
 * Verified rep PRs: a set is a PR when no earlier set moved at least as much
 * load for at least as many reps. The lift's first session sets the baseline.
 */
export function repPRs(sets: LiftSet[]): PrEvent[] {
  const sorted = [...sets].sort((a, b) => a.date.localeCompare(b.date));
  const firstDay = sorted[0]?.date.slice(0, 10);
  const seen: { load: number; reps: number }[] = [];
  const out: PrEvent[] = [];
  for (const s of sorted) {
    const load = totalLoad(s);
    if (s.reps < 1) continue;
    const dominated = seen.some((p) => p.load >= load && p.reps >= s.reps);
    if (!dominated) {
      if (s.date.slice(0, 10) !== firstDay) {
        // Only keep the best PR per day per rep count.
        const sameDay = out.findIndex((p) => p.date.slice(0, 10) === s.date.slice(0, 10) && p.reps === s.reps);
        if (sameDay >= 0) out.splice(sameDay, 1);
        out.push({ date: s.date, weight: s.weight, reps: s.reps, kind: 'rep' });
      }
      seen.push({ load, reps: s.reps });
    }
  }
  return out;
}

export interface Goal {
  id: string;
  lift: string;
  /** Target weight. For bodyweight lifts this is ADDED weight. */
  weight: number;
  reps: number;
  targetDate?: string;
  createdAt: string;
  /** Goal-equivalent value at creation, if known. */
  start?: number;
}

/** What a set says about the goal: the weight (in goal terms) estimated liftable for goal.reps. */
export function goalEquivalent(s: LiftSet, goalReps: number): number | null {
  const e = e1rm(totalLoad(s), s.reps, s.rir);
  if (e == null) return s.reps >= goalReps ? s.weight : null;
  let v = loadForReps(e, goalReps);
  if (s.loadType === 'bodyweight') v -= s.bodyWeight;
  if (s.reps >= goalReps) v = Math.max(v, s.weight);
  return v;
}

export function goalSeries(sets: LiftSet[], goalReps: number): SeriesPoint[] {
  const byDay = new Map<string, number>();
  for (const s of sets) {
    const v = goalEquivalent(s, goalReps);
    if (v == null) continue;
    const d = s.date.slice(0, 10);
    byDay.set(d, Math.max(byDay.get(d) ?? -Infinity, v));
  }
  return [...byDay].sort((a, b) => a[0].localeCompare(b[0])).map(([date, value]) => ({ date, value }));
}

export interface TrendEstimate {
  status: 'insufficient' | 'flat' | 'reached' | 'estimate';
  earliest?: string;
  latest?: string;
  perWeek?: number;
}

/** Linear trend over the recent series. Gives a range, never a promise. */
export function estimateTargetDate(series: SeriesPoint[], target: number, now: Date): TrendEstimate {
  const cutoff = new Date(now.getTime() - 120 * 86_400_000).toISOString().slice(0, 10);
  const pts = series.filter((p) => p.date >= cutoff);
  if (pts.length < 4) return { status: 'insufficient' };
  const t0 = new Date(pts[0].date);
  const xs = pts.map((p) => daysBetween(t0, new Date(p.date)));
  if (xs[xs.length - 1] < 21) return { status: 'insufficient' };
  const ys = pts.map((p) => p.value);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  xs.forEach((x, i) => {
    num += (x - mx) * (ys[i] - my);
    den += (x - mx) ** 2;
  });
  const slope = den > 0 ? num / den : 0;
  const current = Math.max(...ys.slice(-3));
  if (current >= target) return { status: 'reached', perWeek: slope * 7 };
  if (slope <= 0.005) return { status: 'flat', perWeek: slope * 7 };
  const days = (target - current) / slope;
  const at = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString().slice(0, 10);
  // Progress slows as you approach a goal, so the latest estimate is deliberately wide.
  return { status: 'estimate', earliest: at(days), latest: at(days * 1.75), perWeek: slope * 7 };
}

export interface GoalProgress {
  start: number | null;
  current: number | null;
  /** Best verified set at >= goal reps, in goal terms. */
  verifiedBest: { weight: number; reps: number; date: string } | null;
  achieved: boolean;
  /** Current estimated 1RM (total load). */
  e1rm: number | null;
  percent: number;
  milestones: { value: number; reached: boolean }[];
  series: SeriesPoint[];
  trend: TrendEstimate;
  onTrack?: boolean;
}

export function goalProgress(goal: Goal, sets: LiftSet[], now: Date): GoalProgress {
  const series = goalSeries(sets, goal.reps);
  const lastDate = series[series.length - 1]?.date;
  const windowStart = lastDate ? new Date(new Date(lastDate).getTime() - 21 * 86_400_000).toISOString().slice(0, 10) : '';
  const recent = series.filter((p) => p.date >= windowStart);
  const current = recent.length ? Math.max(...recent.map((p) => p.value)) : null;

  let start = goal.start ?? null;
  if (start == null) {
    const after = series.find((p) => p.date >= goal.createdAt.slice(0, 10)) ?? series[0];
    start = after?.value ?? null;
  }

  let verifiedBest: GoalProgress['verifiedBest'] = null;
  for (const s of sets) {
    if (s.reps >= goal.reps && (!verifiedBest || s.weight > verifiedBest.weight)) {
      verifiedBest = { weight: s.weight, reps: s.reps, date: s.date };
    }
  }
  const achieved = !!verifiedBest && verifiedBest.weight >= goal.weight;

  const e1Series = e1rmSeries(sets);
  const e1recent = e1Series.filter((p) => p.date >= windowStart);
  const curE1 = e1recent.length ? Math.max(...e1recent.map((p) => p.value)) : null;

  let percent = 0;
  if (achieved) percent = 100;
  else if (current != null && start != null) {
    const span = goal.weight - start;
    percent = span <= 0 ? (current >= goal.weight ? 100 : 0) : ((current - start) / span) * 100;
    percent = Math.max(0, Math.min(99, percent));
  }

  const milestones: GoalProgress['milestones'] = [];
  if (start != null && goal.weight > start) {
    for (const f of [0.25, 0.5, 0.75]) {
      const v = roundNearest(start + f * (goal.weight - start), 2.5);
      if (v > start && v < goal.weight && !milestones.some((m) => m.value === v)) {
        milestones.push({ value: v, reached: current != null && current >= v });
      }
    }
  }
  milestones.push({ value: goal.weight, reached: achieved });

  const trend = estimateTargetDate(series, goal.weight, now);
  const onTrack = goal.targetDate && trend.status === 'estimate' ? trend.earliest! <= goal.targetDate : undefined;

  return { start, current, verifiedBest, achieved, e1rm: curE1, percent, milestones, series, trend, onTrack };
}
