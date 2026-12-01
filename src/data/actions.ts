import type { WorkoutMode } from '../engine/plan';
import type { SetLog, Template } from '../engine/types';
import { newExerciseLog, plannedSlots, recommendFor, uid } from './derive';
import type { AppState, WorkoutLog } from './model';
import { getState, update } from './store';

const findW = (d: AppState, id: string) => d.workouts.find((w) => w.id === id);

export function startWorkout(tpl: Template, mode: WorkoutMode, lighter: boolean): string {
  const st = getState();
  const now = new Date();
  const planned = new Set(plannedSlots(tpl, mode));
  const w: WorkoutLog = {
    id: uid(),
    templateId: tpl.id,
    templateName: tpl.name,
    date: now.toISOString(),
    status: 'active',
    mode,
    lighter,
    bodyWeight: st.settings.bodyWeight,
    exercises: tpl.slots.map((slot) => newExerciseLog(tpl, slot, recommendFor(st, tpl, slot, now, lighter), !planned.has(slot))),
  };
  update((d) => {
    // Only one active workout at a time; an abandoned one with sets is kept as done.
    for (const o of d.workouts) if (o.status === 'active') o.status = 'done';
    d.workouts = d.workouts.filter((o) => o.exercises.some((e) => e.sets.length) || o.status === 'active');
    d.workouts.push(w);
    d.active = { workoutId: w.id, exerciseIdx: 0 };
  });
  return w.id;
}

export function logSet(workoutId: string, exIdx: number, set: SetLog, restSec: number) {
  update((d) => {
    const w = findW(d, workoutId);
    if (!w) return;
    w.exercises[exIdx].sets.push({ ...set, at: new Date().toISOString() });
    w.exercises[exIdx].skipped = undefined;
    if (d.active) {
      d.active.restEndsAt = Date.now() + restSec * 1000;
      d.active.restTotal = restSec;
    }
  });
}

export function editSet(workoutId: string, exIdx: number, setIdx: number, set: SetLog) {
  update((d) => {
    const e = findW(d, workoutId)?.exercises[exIdx];
    if (e?.sets[setIdx]) e.sets[setIdx] = { ...e.sets[setIdx], ...set };
  });
}

export function deleteSet(workoutId: string, exIdx: number, setIdx: number) {
  update((d) => {
    findW(d, workoutId)?.exercises[exIdx].sets.splice(setIdx, 1);
  });
}

export function setExerciseFlag(workoutId: string, exIdx: number, flag: 'pain' | 'badForm' | 'skipped', on: boolean) {
  update((d) => {
    const e = findW(d, workoutId)?.exercises[exIdx];
    if (e) e[flag] = on || undefined;
  });
}

export function setActiveExercise(idx: number) {
  update((d) => {
    if (d.active) d.active.exerciseIdx = idx;
  }, { silent: true });
}

export function setRest(endsAt: number | undefined, total?: number) {
  update((d) => {
    if (d.active) {
      d.active.restEndsAt = endsAt;
      if (total) d.active.restTotal = total;
    }
  }, { silent: true });
}

/** Returns false if the workout was discarded because nothing was logged. */
export function finishWorkout(workoutId: string): boolean {
  let kept = true;
  update((d) => {
    const w = findW(d, workoutId);
    if (!w) return;
    if (!w.exercises.some((e) => e.sets.length)) {
      d.workouts = d.workouts.filter((x) => x.id !== workoutId);
      kept = false;
    } else {
      w.status = 'done';
      w.finishedAt = new Date().toISOString();
      for (const e of w.exercises) if (!e.sets.length) e.skipped = true;
    }
    d.active = undefined;
  });
  return kept;
}

export function discardWorkout(workoutId: string) {
  update((d) => {
    d.workouts = d.workouts.filter((x) => x.id !== workoutId);
    if (d.active?.workoutId === workoutId) d.active = undefined;
  });
}

export function setBodyWeight(weight: number) {
  update((d) => {
    d.settings.bodyWeight = weight;
    const today = new Date().toISOString().slice(0, 10);
    d.bodyWeightLog = d.bodyWeightLog.filter((b) => b.date !== today).concat({ date: today, weight });
  });
}
