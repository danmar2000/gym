// Deterministic double-progression engine.
//
// Everything is derived from the logged history of a single track (a slot of a
// template, e.g. "Push A / Bench Press"), so editing or deleting a past record
// automatically changes the next recommendation. No hidden state.
//
// Rules (in order):
//  1. A manual working-weight override newer than the last session wins.
//  2. No history -> the starting weight from setup.
//  3. Evaluate the last non-deload session that has at least one logged set.
//     Only sets actually performed are evaluated; missing sets are never failures.
//     - Any set at the working weight below the rep minimum = a miss.
//       One miss holds the weight. `missesBeforeReduce` consecutive misses reduce it.
//     - All prescribed sets at/above the rep maximum with sufficient RIR, for
//       `confirmSessions` consecutive sessions = add the smallest increment.
//     - Otherwise hold the weight and chase reps.
//  4. Pain or technique breakdown blocks any increase (pain twice in a row reduces).
//  5. Long breaks from the lift reduce the weight proportionally.
//  6. A lighter (deload) session takes ~10% off and is ignored by future evaluation.

import type {
  ExerciseDef, ProgressionRules, ProgressionSettings, RecAction, Recommendation, SetLog, Slot, TrackSession,
} from './types';

const EPS = 1e-6;

export interface RecommendInput {
  exercise: ExerciseDef;
  slot: Slot;
  /** Smallest available increment for this exercise, in kg. */
  increment: number;
  sessions: TrackSession[];
  initial?: { weight: number; reps?: number; /** Lift the start was estimated from. */ source?: string };
  override?: { weight: number; date: string };
  /** Most recent date this lift was trained on any track (e.g. bench on Push B counts for Push A). */
  lastLiftDate?: string;
  now: Date;
  rules: ProgressionSettings;
  /** The lifter chose a lighter session today. */
  lighter?: boolean;
}

export const fmtNum = (n: number) => String(Math.round(n * 100) / 100);

export function fmtLoad(weight: number, ex: Pick<ExerciseDef, 'loadType'>): string {
  if (ex.loadType === 'bodyweight') {
    if (Math.abs(weight) < EPS) return 'bodyweight';
    return weight > 0 ? `BW + ${fmtNum(weight)} kg` : `BW − ${fmtNum(-weight)} kg`;
  }
  return `${fmtNum(weight)} kg`;
}

export function roundDown(x: number, step: number): number {
  if (step <= 0) return x;
  return Math.round(Math.floor(x / step + EPS) * step * 1000) / 1000;
}

export function roundNearest(x: number, step: number): number {
  if (step <= 0) return x;
  return Math.round(Math.round(x / step) * step * 1000) / 1000;
}

/** The working weight of a session: the most common set weight, ties resolved upwards. */
export function sessionWeight(sets: SetLog[]): number {
  const counts = new Map<number, number>();
  for (const s of sets) counts.set(s.weight, (counts.get(s.weight) ?? 0) + 1);
  let best = 0;
  let bestCount = -1;
  for (const [w, c] of counts) {
    if (c > bestCount || (c === bestCount && w > best)) {
      best = w;
      bestCount = c;
    }
  }
  return best;
}

export const daysBetween = (a: Date, b: Date) => (b.getTime() - a.getTime()) / 86_400_000;

const setsAt = (s: TrackSession, w: number) => s.sets.filter((x) => x.weight >= w - EPS);
const repsText = (sets: SetLog[]) => sets.map((s) => s.reps).join(', ');
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

interface Eval {
  weight: number;
  atW: SetLog[];
  complete: boolean;
  allTop: boolean;
  miss: boolean;
  rirOk: boolean;
  qualifies: boolean;
}

function evaluate(s: TrackSession, slot: Slot, rules: ProgressionRules): Eval {
  const weight = sessionWeight(s.sets);
  const atW = setsAt(s, weight);
  const complete = atW.length >= slot.sets;
  const allTop = atW.length > 0 && atW.every((x) => x.reps >= slot.repMax);
  const miss = atW.some((x) => x.reps < slot.repMin);
  const rirOk = atW.every((x) => x.rir == null || x.rir >= rules.minRir);
  return { weight, atW, complete, allTop, miss, rirOk, qualifies: complete && allTop && rirOk && !miss };
}

function chaseTargets(slot: Slot, prev: SetLog[], bump: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < slot.sets; i++) {
    const p = prev[i]?.reps ?? prev[prev.length - 1]?.reps ?? slot.repMin;
    out.push(Math.min(slot.repMax, Math.max(slot.repMin, p + bump)));
  }
  return out;
}

const fill = (n: number, v: number) => Array.from({ length: n }, () => v);

function reduceFrom(w: number, fraction: number, inc: number, floor: number): number {
  let next = roundDown(w * (1 - fraction), inc);
  if (next > w - inc + EPS) next = roundDown(w - inc, inc);
  return Math.max(floor, next);
}

/** Break-related reduction as a fraction of the working weight. */
export function breakReduction(gapDays: number): number {
  if (gapDays >= 56) return 0.2;
  if (gapDays >= 28) return 0.1;
  if (gapDays >= 14) return 0.05;
  return 0;
}

export function recommend(input: RecommendInput): Recommendation {
  const { exercise, slot, increment: inc, rules, now } = input;
  const catRules = rules[exercise.category];
  const floor = 0;
  const fmt = (w: number) => fmtLoad(w, exercise);
  const sorted = [...input.sessions].sort((a, b) => a.date.localeCompare(b.date));
  const working = sorted.filter((s) => s.sets.length > 0 && !s.deload);
  const last = working[working.length - 1];

  let weight: number;
  let targetReps: number[];
  let action: RecAction;
  let reason: string;
  let caution: string | undefined;

  if (input.override && (!last || input.override.date >= last.date)) {
    weight = input.override.weight;
    action = 'manual';
    targetReps = last ? chaseTargets(slot, setsAt(last, sessionWeight(last.sets)), 0) : fill(slot.sets, slot.repMin);
    reason = `Using the working weight you set manually.`;
  } else if (!last) {
    weight = input.initial?.weight ?? 0;
    const r = Math.min(slot.repMax, Math.max(slot.repMin, input.initial?.reps ?? slot.repMin));
    targetReps = fill(slot.sets, r);
    action = 'start';
    reason = input.initial?.source
      ? `Estimated from your ${input.initial.source}, with a couple of reps in reserve. Aim for ${r} reps and adjust the weight on your first set if it feels off.`
      : input.initial
      ? `Starting weight from your setup. Aim for ${r} reps on every set.`
      : `No starting weight set yet. Adjust it to what you can lift for ${slot.repMin}–${slot.repMax} reps.`;
  } else {
    const e = evaluate(last, slot, catRules);
    const W = e.weight;
    const where = `in your previous ${last.workoutName} workout`;
    weight = W;

    if (e.miss) {
      // Count consecutive missed sessions at this weight or heavier.
      let streak = 0;
      for (let i = working.length - 1; i >= 0; i--) {
        const ev = evaluate(working[i], slot, catRules);
        if (ev.miss && ev.weight >= W - EPS) streak++;
        else break;
      }
      const short = e.atW.filter((x) => x.reps < slot.repMin).length;
      if (streak >= rules.missesBeforeReduce) {
        weight = reduceFrom(W, rules.reduceFraction, inc, floor);
        if (weight < W - EPS) {
          action = 'reduce';
          targetReps = fill(slot.sets, Math.ceil((slot.repMin + slot.repMax) / 2));
          reason = `You fell short of ${slot.repMin} reps at ${fmt(W)} in your last ${streak} ${last.workoutName} sessions. Resetting to ${fmt(weight)} to rebuild momentum.`;
        } else {
          action = 'hold';
          targetReps = fill(slot.sets, slot.repMin);
          reason = `You fell short of ${slot.repMin} reps in your last ${streak} sessions. Can't go lighter than ${fmt(W)}, so aim for ${slot.repMin} clean reps and stop a rep short of failure.`;
        }
      } else {
        action = 'hold';
        targetReps = chaseTargets(slot, e.atW, 1);
        reason = `${plural(short, 'set')} fell short of ${slot.repMin} reps at ${fmt(W)} ${where} (${repsText(e.atW)}). One tough session doesn't change the plan, so the weight stays the same.`;
      }
    } else if (e.complete && e.allTop && !e.rirOk) {
      action = 'hold';
      targetReps = fill(slot.sets, slot.repMax);
      reason = `You hit ${slot.repMax} reps on every set at ${fmt(W)}, but with less than ${catRules.minRir} rep in reserve. Repeat it with a rep to spare before adding weight.`;
    } else if (e.qualifies) {
      let count = 0;
      for (let i = working.length - 1; i >= 0; i--) {
        const ev = evaluate(working[i], slot, catRules);
        if (ev.qualifies && Math.abs(ev.weight - W) < EPS) count++;
        else break;
      }
      const above = e.atW.some((x) => x.reps > slot.repMax) ? '+' : '';
      const did = `all ${plural(e.atW.length, 'set')} of ${slot.repMax}${above} reps at ${fmt(W)}`;
      if (count >= catRules.confirmSessions) {
        weight = Math.round((W + inc) * 1000) / 1000;
        action = 'increase';
        targetReps = fill(slot.sets, slot.repMin);
        reason = count > 1
          ? `You completed ${did} in your last ${count} ${last.workoutName} workouts.`
          : `You completed ${did} ${where}.`;
      } else {
        action = 'hold';
        targetReps = fill(slot.sets, slot.repMax);
        const need = catRules.confirmSessions - count;
        reason = `You completed ${did} ${where}. Do it ${need === 1 ? 'once more' : `${need} more times`} to confirm, then the weight goes up.`;
      }
    } else {
      action = 'hold';
      targetReps = chaseTargets(slot, e.atW, 1);
      if (!e.complete && e.allTop) {
        reason = `You logged ${e.atW.length} of ${slot.sets} sets at ${fmt(W)} ${where}, all at the top of the range. Complete all ${slot.sets} sets at ${slot.repMax} reps to move up.`;
      } else {
        reason = `Last time at ${fmt(W)}: ${repsText(e.atW)}. Add a rep where you can. Hit ${slot.repMax} on all ${slot.sets} sets to move up.`;
      }
    }

    // Pain / technique safety rules.
    if (last.pain) {
      const prev = working[working.length - 2];
      if (prev?.pain && action !== 'reduce') {
        const reduced = reduceFrom(W, rules.reduceFraction, inc, floor);
        if (reduced < W - EPS) {
          weight = reduced;
          action = 'reduce';
          targetReps = fill(slot.sets, slot.repMin);
        } else {
          weight = W;
          action = 'hold';
        }
        reason = `Pain was reported in your last two ${last.workoutName} sessions. Weight lowered to ${fmt(weight)}.`;
        caution = 'Recurring pain. Consider swapping the exercise or getting it checked.';
      } else {
        if (action === 'increase') {
          weight = W;
          action = 'hold';
          targetReps = chaseTargets(slot, e.atW, 0);
          reason = `You reached the top of the range at ${fmt(W)}, but reported pain. Holding the weight.`;
        }
        caution = 'Pain reported last time. Stop the set if it hurts.';
      }
    } else if (last.badForm && action === 'increase') {
      weight = W;
      action = 'hold';
      targetReps = fill(slot.sets, slot.repMax);
      reason = `You hit the reps at ${fmt(W)}, but technique broke down. Own this weight with clean reps before adding more.`;
      caution = 'Technique flagged last time.';
    }

    // Long breaks: ease back in.
    const lastDates = [sorted[sorted.length - 1]?.date, input.lastLiftDate].filter(Boolean) as string[];
    const lastDate = lastDates.sort().pop();
    if (lastDate) {
      const gap = Math.floor(daysBetween(new Date(lastDate), now));
      const frac = breakReduction(gap);
      if (frac > 0 && weight > floor + EPS) {
        const before = weight;
        let w = roundDown(weight * (1 - frac), inc);
        if (w > before - EPS) w = roundDown(before - inc, inc);
        weight = Math.max(floor, w);
        if (weight < before - EPS) {
          action = 'reentry';
          targetReps = fill(slot.sets, slot.repMin);
          reason = `It's been ${gap} days since you last trained this lift. Easing back in at ${fmt(weight)} (${Math.round(frac * 100)}% lighter than ${fmt(before)}).`;
        }
      }
    }
  }

  if (input.lighter) {
    const before = weight;
    const w = reduceFrom(before, 0.1, inc, floor);
    if (w < before - EPS) weight = w;
    action = 'deload';
    targetReps = fill(slot.sets, slot.repMin);
    reason = `Lighter session: ${fmt(weight)} instead of ${fmt(before)}, ${slot.repMin} reps with 2–3 in reserve. This session won't count against your progression.`;
  }

  return { weight, targetReps, action, reason, caution };
}
