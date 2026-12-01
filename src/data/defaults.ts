import { DEFAULT_PROGRESSION, type ExerciseDef, type Template } from '../engine/types';
import type { AppState } from './model';

const ex = (e: ExerciseDef): [string, ExerciseDef] => [e.id, e];

export const DEFAULT_EXERCISES: Record<string, ExerciseDef> = Object.fromEntries([
  ex({ id: 'bench', name: 'Bench Press', category: 'compound', loadType: 'external', equipment: 'barbell', lift: 'bench', muscles: ['chest', 'triceps', 'shoulders'] }),
  ex({ id: 'ohp', name: 'Overhead Press', category: 'compound', loadType: 'external', equipment: 'barbell', lift: 'ohp', muscles: ['shoulders', 'triceps'] }),
  ex({ id: 'lateral', name: 'Lateral Raise', category: 'isolation', loadType: 'external', equipment: 'dumbbell', lift: 'lateral', muscles: ['shoulders'] }),
  ex({ id: 'triext', name: 'Triceps Extension', category: 'isolation', loadType: 'external', equipment: 'cable', lift: 'triext', muscles: ['triceps'] }),
  ex({ id: 'wpullup', name: 'Weighted Pull-up', category: 'compound', loadType: 'bodyweight', equipment: 'bodyweight', lift: 'pullup', muscles: ['back', 'biceps'] }),
  ex({ id: 'pullup', name: 'Pull-up', category: 'compound', loadType: 'bodyweight', equipment: 'bodyweight', lift: 'pullup', muscles: ['back', 'biceps'] }),
  ex({ id: 'row', name: 'Barbell Row', category: 'compound', loadType: 'external', equipment: 'barbell', lift: 'row', muscles: ['back', 'rear delts', 'biceps'] }),
  ex({ id: 'mrow', name: 'Machine Row', category: 'compound', loadType: 'external', equipment: 'machine', lift: 'mrow', muscles: ['back', 'rear delts'] }),
  ex({ id: 'curl', name: 'Biceps Curl', category: 'isolation', loadType: 'external', equipment: 'dumbbell', lift: 'curl', muscles: ['biceps'] }),
  ex({ id: 'reardelt', name: 'Rear Delt Fly', category: 'isolation', loadType: 'external', equipment: 'dumbbell', lift: 'reardelt', muscles: ['rear delts'] }),
  ex({ id: 'squat', name: 'Squat', category: 'compound', loadType: 'external', equipment: 'barbell', lift: 'squat', muscles: ['quads', 'glutes'] }),
  ex({ id: 'rdl', name: 'Romanian Deadlift', category: 'compound', loadType: 'external', equipment: 'barbell', lift: 'rdl', muscles: ['hamstrings', 'glutes'] }),
  ex({ id: 'deadlift', name: 'Deadlift', category: 'compound', loadType: 'external', equipment: 'barbell', increment: 5, lift: 'deadlift', muscles: ['hamstrings', 'glutes', 'back'] }),
  ex({ id: 'calf', name: 'Calf Raise', category: 'isolation', loadType: 'external', equipment: 'machine', lift: 'calf', muscles: ['calves'] }),
  ex({ id: 'legcurl', name: 'Leg Curl', category: 'isolation', loadType: 'external', equipment: 'machine', lift: 'legcurl', muscles: ['hamstrings'] }),
]);

const s = (exerciseId: string, sets: number, repMin: number, repMax: number, restSec: number) => ({ exerciseId, sets, repMin, repMax, restSec });

export const DEFAULT_TEMPLATES: Template[] = [
  { id: 'pushA', name: 'Push A', slots: [s('bench', 4, 4, 6, 180), s('ohp', 3, 6, 8, 150), s('lateral', 3, 12, 15, 60)] },
  { id: 'pullA', name: 'Pull A', slots: [s('wpullup', 4, 4, 6, 180), s('row', 3, 6, 8, 150), s('curl', 3, 10, 12, 60)] },
  { id: 'legsA', name: 'Legs A', slots: [s('squat', 4, 4, 6, 180), s('rdl', 3, 6, 8, 150), s('calf', 3, 12, 15, 60)] },
  { id: 'pushB', name: 'Push B', slots: [s('bench', 4, 6, 8, 150), s('ohp', 3, 8, 10, 120), s('triext', 3, 10, 12, 60)] },
  { id: 'pullB', name: 'Pull B', slots: [s('pullup', 4, 6, 8, 150), s('mrow', 3, 8, 10, 120), s('reardelt', 3, 12, 15, 60)] },
  { id: 'legsB', name: 'Legs B', slots: [s('deadlift', 3, 3, 5, 180), s('squat', 3, 6, 8, 150), s('legcurl', 3, 10, 12, 60)] },
];

export const LIFT_NAMES: Record<string, string> = {
  bench: 'Bench Press', ohp: 'Overhead Press', squat: 'Squat', deadlift: 'Deadlift', pullup: 'Weighted Pull-up', row: 'Barbell Row', rdl: 'Romanian Deadlift',
};

export const EXAMPLE_GOALS = [
  { lift: 'bench', weight: 100, reps: 1 },
  { lift: 'squat', weight: 120, reps: 1 },
  { lift: 'deadlift', weight: 150, reps: 1 },
  { lift: 'pullup', weight: 25, reps: 5 },
  { lift: 'ohp', weight: 50, reps: 5 },
];

export function freshState(): AppState {
  return {
    version: 1,
    updatedAt: new Date(0).toISOString(),
    setupDone: false,
    settings: {
      bodyWeight: 80,
      increments: { barbell: 2.5, dumbbell: 2, machine: 2.5, cable: 2.5, bodyweight: 1.25 },
      weeklyTarget: 5,
      progression: structuredClone(DEFAULT_PROGRESSION),
    },
    bodyWeightLog: [],
    exercises: structuredClone(DEFAULT_EXERCISES),
    templates: structuredClone(DEFAULT_TEMPLATES),
    tracks: {},
    workouts: [],
    goals: [],
  };
}
