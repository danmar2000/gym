// Shared domain types. The engine modules only depend on this file.

export type Category = 'compound' | 'isolation';
/** external: the logged weight is the load. bodyweight: the logged weight is ADDED load (0 = bodyweight only). */
export type LoadType = 'external' | 'bodyweight';
export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight';

export type Muscle =
  | 'chest' | 'shoulders' | 'triceps' | 'back' | 'biceps' | 'rear delts'
  | 'quads' | 'hamstrings' | 'glutes' | 'calves';

export interface ExerciseDef {
  id: string;
  name: string;
  category: Category;
  loadType: LoadType;
  equipment: Equipment;
  /** Overrides the equipment increment (e.g. 5 kg for deadlift). */
  increment?: number;
  /** Strength-history key. Heavy and volume variants share a lift (e.g. "bench"). */
  lift: string;
  muscles: Muscle[];
}

export interface Slot {
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  restSec: number;
}

export interface Template {
  id: string;
  name: string;
  slots: Slot[];
}

export interface SetLog {
  weight: number;
  reps: number;
  rir?: number | null;
  at?: string;
}

/** One exercise as performed within one workout, viewed from a single progression track. */
export interface TrackSession {
  date: string; // ISO
  workoutName: string;
  sets: SetLog[];
  pain?: boolean;
  badForm?: boolean;
  /** Lighter (deload) sessions are ignored when evaluating progression. */
  deload?: boolean;
}

export interface ProgressionRules {
  /** Consecutive sessions at the top of the range needed before adding weight. */
  confirmSessions: number;
  /** Minimum RIR (when recorded) on every set for an increase to count. */
  minRir: number;
}

export interface ProgressionSettings {
  compound: ProgressionRules;
  isolation: ProgressionRules;
  /** Consecutive sessions below the rep minimum before the weight is reduced. */
  missesBeforeReduce: number;
  /** Fractional reduction after repeated misses, e.g. 0.1. */
  reduceFraction: number;
}

export const DEFAULT_PROGRESSION: ProgressionSettings = {
  compound: { confirmSessions: 1, minRir: 1 },
  isolation: { confirmSessions: 2, minRir: 0 },
  missesBeforeReduce: 2,
  reduceFraction: 0.1,
};

export type RecAction = 'start' | 'manual' | 'increase' | 'hold' | 'reduce' | 'reentry' | 'deload';

export interface Recommendation {
  weight: number;
  /** Target reps per set (length = slot.sets). */
  targetReps: number[];
  action: RecAction;
  /** Short human explanation. */
  reason: string;
  /** Set when pain / form issues or a break influenced the decision. */
  caution?: string;
}
