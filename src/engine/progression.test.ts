import { describe, expect, it } from 'vitest';
import { recommend, roundDown, sessionWeight, type RecommendInput } from './progression';
import { DEFAULT_PROGRESSION, type ExerciseDef, type SetLog, type Slot, type TrackSession } from './types';

const bench: ExerciseDef = {
  id: 'bench', name: 'Bench Press', category: 'compound', loadType: 'external', equipment: 'barbell', lift: 'bench', muscles: ['chest'],
};
const lateral: ExerciseDef = {
  id: 'lateral', name: 'Lateral Raise', category: 'isolation', loadType: 'external', equipment: 'dumbbell', lift: 'lateral', muscles: ['shoulders'],
};
const pullup: ExerciseDef = {
  id: 'wpull', name: 'Weighted Pull-up', category: 'compound', loadType: 'bodyweight', equipment: 'bodyweight', lift: 'pullup', muscles: ['back'],
};
const heavy: Slot = { exerciseId: 'bench', sets: 4, repMin: 4, repMax: 6, restSec: 180 };
const isoSlot: Slot = { exerciseId: 'lateral', sets: 3, repMin: 12, repMax: 15, restSec: 60 };

const NOW = new Date('2026-06-15T18:00:00Z');
const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const sets = (w: number, reps: number[], rir?: number): SetLog[] => reps.map((r) => ({ weight: w, reps: r, rir }));
const sess = (daysAgo: number, w: number, reps: number[], extra: Partial<TrackSession> = {}): TrackSession => ({
  date: day(daysAgo), workoutName: 'Push A', sets: sets(w, reps), ...extra,
});

const base = (over: Partial<RecommendInput>): RecommendInput => ({
  exercise: bench, slot: heavy, increment: 2.5, sessions: [], initial: { weight: 80, reps: 5 }, now: NOW, rules: DEFAULT_PROGRESSION, ...over,
});

describe('helpers', () => {
  it('session weight is the most common weight, ties go up', () => {
    expect(sessionWeight(sets(80, [6, 6, 6]).concat(sets(70, [8])))).toBe(80);
    expect(sessionWeight([{ weight: 80, reps: 5 }, { weight: 82.5, reps: 4 }])).toBe(82.5);
  });
  it('rounds down to the increment grid', () => {
    expect(roundDown(72, 2.5)).toBe(70);
    expect(roundDown(72.5, 2.5)).toBe(72.5);
    expect(roundDown(9.9, 2)).toBe(8);
  });
});

describe('start', () => {
  it('uses the setup weight and expected reps when there is no history', () => {
    const r = recommend(base({}));
    expect(r).toMatchObject({ weight: 80, action: 'start', targetReps: [5, 5, 5, 5] });
  });
  it('clamps expected reps into the range', () => {
    expect(recommend(base({ initial: { weight: 60, reps: 10 } })).targetReps).toEqual([6, 6, 6, 6]);
  });
});

describe('successful progression', () => {
  it('adds the smallest increment after all sets at the top of the range', () => {
    const r = recommend(base({ sessions: [sess(3, 80, [6, 6, 6, 6])] }));
    expect(r.weight).toBe(82.5);
    expect(r.action).toBe('increase');
    expect(r.targetReps).toEqual([4, 4, 4, 4]);
    expect(r.reason).toBe('You completed all 4 sets of 6 reps at 80 kg in your previous Push A workout.');
  });
  it('treats reps above the range as top of range', () => {
    const r = recommend(base({ sessions: [sess(3, 80, [8, 7, 6, 6])] }));
    expect(r.weight).toBe(82.5);
    expect(r.reason).toContain('6+ reps');
  });
  it('uses the actual weight lifted, not the prescribed one', () => {
    const r = recommend(base({ sessions: [sess(3, 85, [6, 6, 6, 6])] }));
    expect(r.weight).toBe(87.5);
  });
  it('respects the configured increment', () => {
    expect(recommend(base({ increment: 1.25, sessions: [sess(3, 80, [6, 6, 6, 6])] })).weight).toBe(81.25);
    expect(recommend(base({ increment: 5, sessions: [sess(3, 140, [6, 6, 6, 6])] })).weight).toBe(145);
  });
  it('does not increase when RIR was insufficient', () => {
    const s = sess(3, 80, [6, 6, 6, 6]);
    s.sets[3].rir = 0;
    const r = recommend(base({ sessions: [s] }));
    expect(r.weight).toBe(80);
    expect(r.action).toBe('hold');
  });
  it('increases when RIR was recorded and sufficient', () => {
    const s: TrackSession = { date: day(2), workoutName: 'Push A', sets: sets(80, [6, 6, 6, 6], 2) };
    expect(recommend(base({ sessions: [s] })).weight).toBe(82.5);
  });
});

describe('stalled performance', () => {
  it('holds the weight within the range and chases one more rep per set', () => {
    const r = recommend(base({ sessions: [sess(3, 80, [6, 6, 5, 4])] }));
    expect(r.weight).toBe(80);
    expect(r.action).toBe('hold');
    expect(r.targetReps).toEqual([6, 6, 6, 5]);
  });
  it('does not reduce after one bad workout', () => {
    const r = recommend(base({ sessions: [sess(10, 80, [6, 6, 5, 5]), sess(3, 80, [5, 4, 3, 3])] }));
    expect(r.weight).toBe(80);
    expect(r.action).toBe('hold');
    expect(r.reason).toContain("One tough session doesn't change the plan");
  });
  it('reduces after repeated misses at the same weight', () => {
    const r = recommend(base({ sessions: [sess(10, 80, [5, 4, 3, 3]), sess(3, 80, [4, 3, 3, 3])] }));
    expect(r.action).toBe('reduce');
    expect(r.weight).toBe(70); // 80 * 0.9 = 72 -> rounded down to the 2.5 kg grid
  });
  it('reduced weights stay on the increment grid', () => {
    const r = recommend(base({ sessions: [sess(10, 82.5, [3, 3, 3, 3]), sess(3, 82.5, [3, 3, 3, 3])] }));
    expect(r.weight).toBe(72.5); // 74.25 -> 72.5
  });
  it('counts a miss at a heavier weight toward the streak', () => {
    const r = recommend(base({ sessions: [sess(10, 82.5, [3, 3, 3, 3]), sess(3, 80, [4, 3, 3, 3])] }));
    expect(r.action).toBe('reduce');
  });
  it('a successful session in between resets the miss streak', () => {
    const r = recommend(base({ sessions: [sess(17, 80, [3, 3, 3, 3]), sess(10, 80, [5, 5, 5, 5]), sess(3, 80, [3, 3, 4, 4])] }));
    expect(r.action).toBe('hold');
    expect(r.weight).toBe(80);
  });
});

describe('missed and partial workouts', () => {
  it('missed workouts (no record) do not affect progression', () => {
    const r = recommend(base({ sessions: [sess(9, 80, [6, 6, 6, 6])] }));
    expect(r.weight).toBe(82.5);
  });
  it('skipped exercise (zero sets) is ignored, not a failure', () => {
    const r = recommend(base({ sessions: [sess(10, 80, [6, 6, 6, 6]), sess(3, 80, [])] }));
    expect(r.weight).toBe(82.5);
    expect(r.action).toBe('increase');
  });
  it('missing sets are not failures: 2 of 4 sets at the top holds the weight', () => {
    const r = recommend(base({ sessions: [sess(3, 80, [6, 6])] }));
    expect(r.weight).toBe(80);
    expect(r.action).toBe('hold');
    expect(r.reason).toContain('2 of 4 sets');
  });
  it('partial sessions never count toward a reduction streak unless a performed set missed', () => {
    const r = recommend(base({ sessions: [sess(10, 80, [5]), sess(3, 80, [5, 5])] }));
    expect(r.action).toBe('hold');
    expect(r.weight).toBe(80);
  });
});

describe('safety', () => {
  it('never increases when pain is reported', () => {
    const r = recommend(base({ sessions: [sess(3, 80, [6, 6, 6, 6], { pain: true })] }));
    expect(r.weight).toBe(80);
    expect(r.action).toBe('hold');
    expect(r.caution).toBeTruthy();
  });
  it('reduces after pain in two consecutive sessions', () => {
    const r = recommend(base({ sessions: [sess(10, 80, [6, 6, 6, 6], { pain: true }), sess(3, 80, [6, 6, 6, 6], { pain: true })] }));
    expect(r.weight).toBeLessThan(80);
    expect(r.action).toBe('reduce');
  });
  it('never increases after technique breakdown', () => {
    const r = recommend(base({ sessions: [sess(3, 80, [6, 6, 6, 6], { badForm: true })] }));
    expect(r.weight).toBe(80);
    expect(r.caution).toMatch(/Technique/);
  });
});

describe('breaks and fatigue', () => {
  it('no adjustment for under two weeks', () => {
    expect(recommend(base({ sessions: [sess(13, 80, [6, 6, 5, 5])] })).weight).toBe(80);
  });
  it('eases back in after a long break', () => {
    const r = recommend(base({ sessions: [sess(30, 80, [6, 6, 5, 5])] }));
    expect(r.action).toBe('reentry');
    expect(r.weight).toBe(70); // -10% = 72 -> 70 on the grid
    expect(r.reason).toContain('30 days');
  });
  it('a long break after a top session still eases in from the increased weight', () => {
    const r = recommend(base({ sessions: [sess(60, 100, [6, 6, 6, 6])] }));
    expect(r.weight).toBe(80); // 102.5 * 0.8 = 82 -> 80
  });
  it('training the same lift on another track counts as recent', () => {
    const r = recommend(base({ sessions: [sess(30, 80, [6, 6, 5, 5])], lastLiftDate: day(4) }));
    expect(r.weight).toBe(80);
  });
  it('lighter session reduces ~10% and targets the minimum', () => {
    const r = recommend(base({ sessions: [sess(3, 80, [6, 6, 5, 5])], lighter: true }));
    expect(r.action).toBe('deload');
    expect(r.weight).toBe(70);
    expect(r.targetReps).toEqual([4, 4, 4, 4]);
  });
  it('deload sessions are ignored by future evaluation', () => {
    const r = recommend(base({
      sessions: [sess(10, 80, [6, 6, 6, 6]), sess(3, 72, [4, 4, 4, 4], { deload: true })],
    }));
    expect(r.weight).toBe(82.5);
  });
});

describe('heavy vs volume tracks', () => {
  it('each track progresses independently from its own history', () => {
    const vol: Slot = { exerciseId: 'bench', sets: 4, repMin: 6, repMax: 8, restSec: 120 };
    const heavyHistory = [sess(7, 85, [6, 6, 6, 6])];
    const volHistory = [{ ...sess(4, 75, [8, 8, 7, 7]), workoutName: 'Push B' }];
    const h = recommend(base({ sessions: heavyHistory, lastLiftDate: day(4) }));
    const v = recommend(base({ slot: vol, sessions: volHistory, lastLiftDate: day(4) }));
    expect(h.weight).toBe(87.5);
    expect(v.weight).toBe(75);
    expect(v.targetReps).toEqual([8, 8, 8, 8]);
  });
});

describe('compound vs isolation rates', () => {
  it('isolation needs two consecutive top-range sessions by default', () => {
    const one = recommend(base({ exercise: lateral, slot: isoSlot, increment: 2, sessions: [sess(3, 10, [15, 15, 15])] }));
    expect(one.weight).toBe(10);
    expect(one.reason).toContain('once more');
    const two = recommend(base({ exercise: lateral, slot: isoSlot, increment: 2, sessions: [sess(10, 10, [15, 15, 15]), sess(3, 10, [15, 15, 15])] }));
    expect(two.weight).toBe(12);
    expect(two.action).toBe('increase');
  });
  it('isolation accepts 0 RIR by default', () => {
    const s = sess(3, 10, [15, 15, 15]);
    s.sets.forEach((x) => (x.rir = 0));
    const r = recommend(base({
      exercise: lateral, slot: isoSlot, increment: 2,
      rules: { ...DEFAULT_PROGRESSION, isolation: { confirmSessions: 1, minRir: 0 } }, sessions: [s],
    }));
    expect(r.weight).toBe(12);
  });
});

describe('weighted pull-ups', () => {
  const slot: Slot = { exerciseId: 'wpull', sets: 4, repMin: 4, repMax: 6, restSec: 180 };
  it('progresses added weight, not body weight', () => {
    const r = recommend(base({ exercise: pullup, slot, increment: 1.25, sessions: [sess(3, 10, [6, 6, 6, 6])] }));
    expect(r.weight).toBe(11.25);
    expect(r.reason).toContain('BW + 10 kg');
  });
  it('cannot reduce below bodyweight', () => {
    const r = recommend(base({ exercise: pullup, slot, increment: 1.25, sessions: [sess(10, 0, [3, 3, 3, 3]), sess(3, 0, [3, 3, 3, 2])] }));
    expect(r.weight).toBe(0);
    expect(r.action).toBe('hold');
  });
});

describe('manual override and edited history', () => {
  it('an override newer than the last session wins', () => {
    const r = recommend(base({ sessions: [sess(5, 80, [6, 6, 6, 6])], override: { weight: 90, date: day(1) } }));
    expect(r).toMatchObject({ weight: 90, action: 'manual' });
  });
  it('a session logged after the override is evaluated normally', () => {
    const r = recommend(base({ sessions: [sess(1, 90, [6, 6, 6, 6])], override: { weight: 90, date: day(5) } }));
    expect(r.weight).toBe(92.5);
  });
  it('editing a past session changes the recommendation (pure function of history)', () => {
    const original = [sess(10, 80, [5, 5, 5, 5]), sess(3, 80, [6, 6, 6, 5])];
    expect(recommend(base({ sessions: original })).weight).toBe(80);
    const edited = original.map((s, i) => (i === 1 ? { ...s, sets: sets(80, [6, 6, 6, 6]) } : s));
    expect(recommend(base({ sessions: edited })).weight).toBe(82.5);
  });
  it('history order does not matter', () => {
    const a = [sess(10, 80, [3, 3, 3, 3]), sess(3, 80, [6, 6, 6, 6])];
    expect(recommend(base({ sessions: [...a].reverse() })).weight).toBe(82.5);
  });
});
