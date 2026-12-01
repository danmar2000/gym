import type { WorkoutMode } from '../engine/plan';
import type { Goal } from '../engine/strength';
import type { Equipment, ExerciseDef, ProgressionSettings, RecAction, SetLog, Slot, Template } from '../engine/types';

export interface TrackConfig {
  initialWeight?: number;
  initialReps?: number;
  /** Set when the starting weight was estimated from another lift during setup. */
  source?: string;
  /** Manual working-weight override; wins until a newer session exists. */
  override?: { weight: number; date: string };
}

export interface ExerciseLog {
  trackId: string;
  exerciseId: string;
  /** Snapshot of the prescription at the time of the workout. */
  slot: Slot;
  recommended: { weight: number; targetReps: number[]; action: RecAction; reason: string };
  sets: SetLog[];
  pain?: boolean;
  badForm?: boolean;
  /** Not performed in this session (mode or skipped). Never treated as a failure. */
  skipped?: boolean;
}

export interface WorkoutLog {
  id: string;
  templateId: string;
  templateName: string;
  date: string; // ISO start
  finishedAt?: string;
  status: 'active' | 'done';
  mode: WorkoutMode;
  lighter: boolean;
  bodyWeight: number;
  exercises: ExerciseLog[];
}

export interface Settings {
  bodyWeight: number;
  increments: Record<Equipment, number>;
  weeklyTarget: number;
  progression: ProgressionSettings;
}

export interface AppState {
  version: 1;
  updatedAt: string;
  setupDone: boolean;
  settings: Settings;
  bodyWeightLog: { date: string; weight: number }[];
  exercises: Record<string, ExerciseDef>;
  templates: Template[];
  tracks: Record<string, TrackConfig>;
  workouts: WorkoutLog[];
  goals: Goal[];
  /** Runtime UI state for the active workout (survives reloads). */
  active?: { workoutId: string; exerciseIdx: number; restEndsAt?: number; restTotal?: number };
}

export const trackId = (templateId: string, exerciseId: string) => `${templateId}:${exerciseId}`;
