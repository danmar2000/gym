import { describe, expect, it } from 'vitest';
import { e1rm, estimateTargetDate, goalEquivalent, goalProgress, repPRs, type Goal, type LiftSet } from './strength';
import { estimateMinutes, fatigueSignal, nextTemplateId, slotsForMode } from './plan';
import type { Template } from './types';

const NOW = new Date('2026-06-15T12:00:00Z');
const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const ext = (daysAgo: number, weight: number, reps: number, rir?: number): LiftSet => ({
  date: day(daysAgo), weight, reps, rir, bodyWeight: 80, loadType: 'external',
});

describe('e1RM', () => {
  it('a single at 0 RIR equals the weight', () => expect(e1rm(100, 1)).toBe(100));
  it('Epley for multiple reps', () => expect(e1rm(90, 5)).toBeCloseTo(105));
  it('RIR adds reps (capped at 3)', () => {
    expect(e1rm(90, 5, 1)).toBeCloseTo(108);
    expect(e1rm(90, 5, 9)).toBeCloseTo(e1rm(90, 5, 3)!);
  });
  it('ignores sets above 12 reps', () => expect(e1rm(20, 15)).toBeNull());
});

describe('rep PRs', () => {
  it('first session is the baseline; later dominating sets are PRs', () => {
    const prs = repPRs([ext(20, 80, 5), ext(13, 82.5, 5), ext(6, 80, 4), ext(2, 80, 7)]);
    expect(prs.map((p) => `${p.weight}x${p.reps}`)).toEqual(['82.5x5', '80x7']);
  });
});

describe('goals', () => {
  const goal: Goal = { id: 'g', lift: 'bench', weight: 100, reps: 1, createdAt: day(60) };

  it('tracks start, current, percent and keeps estimates separate from verified PRs', () => {
    const sets = [ext(56, 80, 5), ext(42, 82.5, 5), ext(28, 85, 5), ext(14, 87.5, 5), ext(3, 90, 5)];
    const p = goalProgress(goal, sets, NOW);
    expect(p.start).toBeCloseTo(80 * (1 + 5 / 30));
    expect(p.current).toBeCloseTo(105);
    expect(p.e1rm).toBeCloseTo(105);
    expect(p.verifiedBest?.weight).toBe(90); // a real set, not an estimate
    expect(p.achieved).toBe(false); // estimated 105 > 100 but never lifted 100x1
    expect(p.percent).toBeLessThan(100);
    expect(p.milestones[p.milestones.length - 1]).toEqual({ value: 100, reached: false });
  });

  it('achieved only with a verified set', () => {
    const p = goalProgress(goal, [ext(10, 95, 3), ext(2, 100, 1)], NOW);
    expect(p.achieved).toBe(true);
    expect(p.percent).toBe(100);
  });

  it('weighted pull-up goals are measured in added weight', () => {
    const bw = (daysAgo: number, added: number, reps: number): LiftSet => ({ date: day(daysAgo), weight: added, reps, bodyWeight: 80, loadType: 'bodyweight' });
    // 80 + 20 = 100 total for 5 -> goal-equivalent at 5 reps is +20
    expect(goalEquivalent(bw(1, 20, 5), 5)).toBeCloseTo(20);
    const g: Goal = { id: 'p', lift: 'pullup', weight: 25, reps: 5, createdAt: day(40) };
    const p = goalProgress(g, [bw(30, 10, 5), bw(2, 20, 5)], NOW);
    expect(p.start).toBeCloseTo(10);
    expect(p.current).toBeCloseTo(20);
    expect(p.percent).toBeCloseTo(66.7, 0);
  });

  it('estimates a target date range from a positive trend', () => {
    const series = [0, 14, 28, 42].map((d, i) => ({ date: day(42 - d).slice(0, 10), value: 90 + i * 2.5 }));
    const t = estimateTargetDate(series, 100, NOW);
    expect(t.status).toBe('estimate');
    expect(t.earliest! < t.latest!).toBe(true);
    expect(t.perWeek).toBeCloseTo(1.25);
  });

  it('needs enough data and an upward trend', () => {
    expect(estimateTargetDate([{ date: day(3).slice(0, 10), value: 90 }], 100, NOW).status).toBe('insufficient');
    const flat = [0, 14, 28, 42].map((d) => ({ date: day(42 - d).slice(0, 10), value: 90 }));
    expect(estimateTargetDate(flat, 100, NOW).status).toBe('flat');
  });
});

describe('rotation and modes', () => {
  const templates: Template[] = ['pa', 'pla', 'la', 'pb', 'plb', 'lb'].map((id) => ({ id, name: id, slots: [] }));
  it('starts at the first workout', () => expect(nextTemplateId(templates, [])).toBe('pa'));
  it('advances after the last completed workout regardless of days missed', () => {
    expect(nextTemplateId(templates, [{ templateId: 'pa', date: day(30) }])).toBe('pla');
  });
  it('wraps around', () => expect(nextTemplateId(templates, [{ templateId: 'lb', date: day(1) }, { templateId: 'pa', date: day(9) }])).toBe('pa'));
  it('modes select exercise prefixes', () => {
    expect(slotsForMode([1, 2, 3], 'full')).toEqual([1, 2, 3]);
    expect(slotsForMode([1, 2, 3], 'short')).toEqual([1, 2]);
    expect(slotsForMode([1, 2, 3], 'minimum')).toEqual([1]);
  });
  it('estimates 30-35 minutes for a default workout', () => {
    const m = estimateMinutes(
      [
        { exerciseId: 'a', sets: 4, repMin: 4, repMax: 6, restSec: 180 },
        { exerciseId: 'b', sets: 3, repMin: 6, repMax: 8, restSec: 120 },
        { exerciseId: 'c', sets: 3, repMin: 12, repMax: 15, restSec: 60 },
      ],
      { a: { category: 'compound' } as never, b: { category: 'compound' } as never, c: { category: 'isolation' } as never },
    );
    expect(m).toBeGreaterThanOrEqual(28);
    expect(m).toBeLessThanOrEqual(38);
  });
});

describe('fatigue', () => {
  it('suggests a lighter session after repeated misses across lifts', () => {
    const o = [1, 2, 3, 4].map((d, i) => ({ date: day(d), miss: i < 3, failureSets: 0 }));
    expect(fatigueSignal(o, NOW).suggest).toBe(true);
  });
  it('ignores old misses', () => {
    const o = [20, 21, 22, 1].map((d) => ({ date: day(d), miss: true, failureSets: 0 }));
    expect(fatigueSignal(o, NOW).suggest).toBe(false);
  });
});
