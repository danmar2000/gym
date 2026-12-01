import { describe, expect, it } from 'vitest';
import { DEFAULT_EXERCISES, DEFAULT_TEMPLATES } from './defaults';
import { seedTracks } from './seed';

const inc = { barbell: 2.5, dumbbell: 2, machine: 2.5, cable: 2.5, bodyweight: 1.25 } as const;
const seed = (refs: Parameters<typeof seedTracks>[2], bw = 80) =>
  seedTracks(DEFAULT_TEMPLATES, DEFAULT_EXERCISES, refs, bw, (e) => e.increment ?? inc[e.equipment], (l) => l);

describe('starting weights from main lifts', () => {
  const s = seed({ bench: { weight: 80, reps: 5 }, squat: { weight: 100, reps: 5 }, deadlift: { weight: 140, reps: 5 }, ohp: { weight: 50, reps: 5 }, pullup: { weight: 10, reps: 5 }, row: { weight: 70, reps: 8 } });

  it('every default exercise gets a weight', () => {
    expect(Object.keys(s)).toHaveLength(18);
  });
  it('heavy day is heavier than volume day, both below the reference set', () => {
    const heavy = s['pushA:bench'].initialWeight!;
    const vol = s['pushB:bench'].initialWeight!;
    expect(heavy).toBeGreaterThan(vol);
    expect(heavy).toBeLessThanOrEqual(80);
    expect(heavy).toBe(77.5); // e1RM 93.3 -> 6 reps (4 + 2 RIR) -> 77.8 -> 77.5
    expect(s['pushA:bench'].initialReps).toBe(4);
  });
  it('rounds to each exercise increment', () => {
    expect(s['legsB:deadlift'].initialWeight! % 5).toBe(0);
    expect(s['pushA:lateral'].initialWeight! % 2).toBe(0);
  });
  it('accessories are plausible and record their source', () => {
    expect(s['pushA:lateral'].initialWeight).toBeGreaterThanOrEqual(4);
    expect(s['pushA:lateral'].initialWeight).toBeLessThanOrEqual(12);
    expect(s['pushA:lateral'].source).toBe('ohp');
    expect(s['pushB:triext'].source).toBe('bench');
  });
  it('pull-ups convert body weight + added load correctly', () => {
    // (80+10) x5 -> e1RM 105 -> 6 reps: 87.5 total -> +7.5 added (1.25 grid)
    expect(s['pullA:wpullup'].initialWeight).toBe(7.5);
    expect(s['pullB:pullup'].initialWeight).toBeLessThan(7.5);
    expect(s['pullB:pullup'].initialWeight).toBeGreaterThanOrEqual(0);
  });
  it('blank lifts leave their exercises unset', () => {
    const only = seed({ bench: { weight: 80, reps: 5 } });
    expect(Object.keys(only).sort()).toEqual(['pushA:bench', 'pushB:bench', 'pushB:triext']);
  });
  it('barbell estimates never go below the empty bar', () => {
    expect(seed({ deadlift: { weight: 20, reps: 3 } })['legsA:rdl'].initialWeight).toBe(20);
  });
});
