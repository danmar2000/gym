// Derives starting weights for every exercise from a few reference sets on the
// main lifts, so setup only asks for ~6 numbers. Deliberately conservative:
// starts at the bottom of each rep range with ~2 reps in reserve. The first
// logged session corrects any misestimate (the engine uses the weight you
// actually lift).

import { roundDown } from '../engine/progression';
import type { ExerciseDef, Template } from '../engine/types';
import { trackId, type TrackConfig } from './model';

export interface RefSet { weight: number; reps: number }

/** Lifts asked for during setup, in display order. */
export const KEY_LIFTS: { lift: string; name: string; hint: string; placeholder: [string, string] }[] = [
  { lift: 'bench', name: 'Bench Press', hint: 'kg', placeholder: ['80', '5'] },
  { lift: 'squat', name: 'Squat', hint: 'kg', placeholder: ['100', '5'] },
  { lift: 'deadlift', name: 'Deadlift', hint: 'kg', placeholder: ['120', '5'] },
  { lift: 'ohp', name: 'Overhead Press', hint: 'kg', placeholder: ['50', '5'] },
  { lift: 'pullup', name: 'Pull-up', hint: 'added kg', placeholder: ['0', '8'] },
  { lift: 'row', name: 'Barbell Row', hint: 'kg', placeholder: ['70', '8'] },
];

/** Accessory estimates: exercise e1RM ≈ factor × source lift e1RM. Rough, then self-correcting. */
export const DERIVED: Record<string, { from: string; factor: number }> = {
  rdl: { from: 'deadlift', factor: 0.7 },
  mrow: { from: 'row', factor: 0.9 },
  curl: { from: 'row', factor: 0.18 },
  reardelt: { from: 'row', factor: 0.1 },
  lateral: { from: 'ohp', factor: 0.17 },
  triext: { from: 'bench', factor: 0.4 },
  calf: { from: 'squat', factor: 0.9 },
  legcurl: { from: 'squat', factor: 0.4 },
};

const RIR = 2;
const epley = (load: number, reps: number) => (reps <= 1 ? load : load * (1 + reps / 30));
const loadFor = (oneRm: number, reps: number) => oneRm / (1 + reps / 30);

export interface Seeded extends TrackConfig { source: string }

export function seedTracks(
  templates: Template[],
  exercises: Record<string, ExerciseDef>,
  refs: Record<string, RefSet | undefined>,
  bodyWeight: number,
  incrementOf: (ex: ExerciseDef) => number,
  liftName: (lift: string) => string,
): Record<string, Seeded> {
  // e1RM per reference lift, in total load (body weight included for bodyweight lifts).
  const oneRm: Record<string, number> = {};
  for (const [lift, r] of Object.entries(refs)) {
    if (!r || !(r.reps >= 1)) continue;
    const ex = Object.values(exercises).find((e) => e.lift === lift);
    const total = ex?.loadType === 'bodyweight' ? bodyWeight + r.weight : r.weight;
    if (total > 0) oneRm[lift] = epley(total, Math.min(r.reps, 15));
  }

  const out: Record<string, Seeded> = {};
  for (const t of templates) {
    for (const slot of t.slots) {
      const ex = exercises[slot.exerciseId];
      if (!ex) continue;
      let e1: number | undefined;
      let source: string;
      if (oneRm[ex.lift] != null) {
        e1 = oneRm[ex.lift];
        source = liftName(ex.lift);
      } else if (DERIVED[ex.id] && oneRm[DERIVED[ex.id].from] != null) {
        e1 = oneRm[DERIVED[ex.id].from] * DERIVED[ex.id].factor;
        source = liftName(DERIVED[ex.id].from);
      } else continue;
      let load = loadFor(e1, slot.repMin + RIR);
      if (ex.loadType === 'bodyweight') load = Math.max(0, load - bodyWeight);
      const inc = incrementOf(ex);
      let w = Math.max(0, roundDown(load, inc));
      if (ex.equipment === 'barbell') w = Math.max(20, w); // empty bar
      out[trackId(t.id, slot.exerciseId)] = { initialWeight: w, initialReps: slot.repMin, source };
    }
  }
  return out;
}
