import { useEffect, useRef, useState } from 'react';
import { fmtLoad, fmtNum } from '../engine/progression';
import type { SetLog } from '../engine/types';
import { deleteSet, discardWorkout, editSet, finishWorkout, logSet, setActiveExercise, setExerciseFlag, setRest } from '../data/actions';
import { activeWorkout, incrementFor } from '../data/derive';
import type { ExerciseLog, WorkoutLog } from '../data/model';
import { useAppState } from '../data/store';
import { ActionBadge, fmtClock, Icon, Sheet, Stepper, useNow } from './kit';

const RIRS: (number | null)[] = [null, 0, 1, 2, 3, 4];

let audio: AudioContext | null = null;
function primeAudio() {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
  } catch { /* no audio */ }
}
function beep() {
  try {
    if (!audio) return;
    for (const [i, f] of [880, 1175].entries()) {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, audio.currentTime + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + i * 0.18 + 0.16);
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + i * 0.18);
      o.stop(audio.currentTime + i * 0.18 + 0.2);
    }
  } catch { /* ignore */ }
  navigator.vibrate?.([200, 100, 200]);
}

export function Workout({ onClose, onFinished }: { onClose: () => void; onFinished: (id: string | null) => void }) {
  const st = useAppState();
  const w = activeWorkout(st);
  const [finishSheet, setFinishSheet] = useState(false);
  const [editing, setEditing] = useState<{ ex: number; set: number } | null>(null);

  if (!w || !st.active) {
    return (
      <div className="empty">
        No active workout.
        <div className="mt"><button className="btn" onClick={onClose}>Back</button></div>
      </div>
    );
  }

  const exIdx = Math.min(st.active.exerciseIdx, w.exercises.length - 1);
  const log = w.exercises[exIdx];
  const ex = st.exercises[log.exerciseId];
  const inc = ex ? incrementFor(st, ex) : 2.5;
  const included = w.exercises.map((e, i) => ({ e, i })).filter(({ e }) => !e.skipped || e.sets.length);
  const allDone = included.every(({ e }) => e.sets.length >= e.slot.sets);
  const nextIdx = w.exercises.findIndex((e, i) => i > exIdx && !e.skipped);

  return (
    <div>
      <div className="row between">
        <button className="btn ghost sm" onClick={onClose} aria-label="Back to today">{Icon.back()}</button>
        <div className="center">
          <div style={{ fontWeight: 700 }}>{w.templateName}{w.lighter ? ' · lighter' : ''}</div>
          <Elapsed since={w.date} />
        </div>
        <button className={`btn sm ${allDone ? 'primary' : ''}`} onClick={() => setFinishSheet(true)}>Finish</button>
      </div>

      <div className="row mt" style={{ gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
        {w.exercises.map((e, i) => {
          const name = st.exercises[e.exerciseId]?.name ?? e.exerciseId;
          const done = e.sets.length >= e.slot.sets;
          return (
            <button
              key={i}
              className={`pill`}
              style={{
                flex: 'none', minHeight: 40, opacity: e.skipped && !e.sets.length ? 0.45 : 1,
                borderColor: i === exIdx ? 'var(--accent)' : undefined, background: i === exIdx ? 'var(--surface-3)' : undefined,
              }}
              onClick={() => setActiveExercise(i)}
            >
              {done ? <span style={{ color: 'var(--accent)' }}>{Icon.check(14)}</span> : <span className="faint num">{i + 1}</span>}
              {name}
              <span className="faint num">{e.sets.length}/{e.slot.sets}</span>
            </button>
          );
        })}
      </div>

      {ex ? (
        <ExercisePanel
          key={exIdx}
          w={w}
          exIdx={exIdx}
          log={log}
          inc={inc}
          restEndsAt={st.active.restEndsAt}
          restTotal={st.active.restTotal}
          nextName={nextIdx >= 0 ? st.exercises[w.exercises[nextIdx].exerciseId]?.name : undefined}
          onNext={() => (nextIdx >= 0 ? setActiveExercise(nextIdx) : setFinishSheet(true))}
          onEdit={(set) => setEditing({ ex: exIdx, set })}
          allDone={allDone}
        />
      ) : <div className="empty">This exercise no longer exists.</div>}

      {editing ? (
        <EditSetSheet
          w={w}
          exIdx={editing.ex}
          setIdx={editing.set}
          inc={inc}
          onClose={() => setEditing(null)}
        />
      ) : null}

      {finishSheet ? (
        <Sheet onClose={() => setFinishSheet(false)}>
          <h3>Finish workout?</h3>
          <p className="muted small" style={{ margin: '6px 0 16px' }}>
            {allDone
              ? 'All planned sets are logged. Nice work.'
              : 'Some planned sets aren’t logged. That’s fine: only the sets you did are evaluated, and missing sets never count as failures.'}
          </p>
          <div className="stack">
            <button className="btn primary big" onClick={() => onFinished(finishWorkout(w.id) ? w.id : null)}>Finish & save</button>
            <button className="btn block" onClick={() => setFinishSheet(false)}>Keep going</button>
            <button
              className="btn block danger ghost"
              onClick={() => {
                if (confirm('Discard this workout and all its sets?')) {
                  discardWorkout(w.id);
                  onFinished(null);
                }
              }}
            >
              Discard workout
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}

function Elapsed({ since }: { since: string }) {
  const now = useNow(1000);
  return <div className="muted tiny num">{fmtClock((now - new Date(since).getTime()) / 1000)}</div>;
}

function ExercisePanel({ w, exIdx, log, inc, restEndsAt, restTotal, nextName, onNext, onEdit, allDone }: {
  w: WorkoutLog; exIdx: number; log: ExerciseLog; inc: number; restEndsAt?: number; restTotal?: number;
  nextName?: string; onNext: () => void; onEdit: (setIdx: number) => void; allDone: boolean;
}) {
  const st = useAppState();
  const ex = st.exercises[log.exerciseId];
  const rec = log.recommended;
  const setIdx = log.sets.length;
  const planned = log.slot.sets;
  const exDone = setIdx >= planned;
  const lastSet = log.sets[setIdx - 1];
  const defaultReps = rec.targetReps[setIdx] ?? lastSet?.reps ?? log.slot.repMin;
  const [weight, setWeight] = useState(lastSet?.weight ?? rec.weight);
  const [reps, setReps] = useState(defaultReps);
  const [rir, setRir] = useState<number | null>(null);
  const [extra, setExtra] = useState(false);
  const [showWhy, setShowWhy] = useState(false);

  // Pre-fill each new set: keep the weight you actually used, target reps from the plan.
  useEffect(() => {
    setWeight(log.sets[setIdx - 1]?.weight ?? rec.weight);
    setReps(rec.targetReps[setIdx] ?? log.sets[setIdx - 1]?.reps ?? log.slot.repMin);
    setRir(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setIdx]);

  if (log.skipped && !log.sets.length) {
    return (
      <div className="card mt-lg stack center">
        <h3>{ex.name}</h3>
        <p className="muted small">Skipped for this {w.mode} workout. Skipping never counts as a failure.</p>
        <button className="btn primary block" onClick={() => setExerciseFlag(w.id, exIdx, 'skipped', false)}>Do it anyway</button>
        {nextName ? <button className="btn block" onClick={onNext}>Next: {nextName}</button> : null}
      </div>
    );
  }

  const showEntry = !exDone || extra;
  const restSec = log.slot.restSec;

  return (
    <div className="mt-lg" style={{ paddingBottom: 90 }}>
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div className="grow">
          <h1 style={{ fontSize: 26 }}>{ex.name}</h1>
          <div className="muted small num">
            {planned} × {log.slot.repMin}–{log.slot.repMax} · target {fmtLoad(rec.weight, ex)}
          </div>
        </div>
        <button className="btn ghost sm" style={{ padding: '0 4px' }} onClick={() => setShowWhy(!showWhy)}>
          <ActionBadge action={rec.action} />
        </button>
      </div>
      {showWhy ? <p className="reason" style={{ marginTop: 8 }}>{rec.reason}</p> : null}

      <RestTimer endsAt={restEndsAt} total={restTotal ?? restSec} />

      {showEntry ? (
        <div className="stack-lg mt">
          <Stepper
            label={ex.loadType === 'bodyweight' ? 'Added weight' : 'Weight'}
            suffix="kg"
            value={weight}
            step={inc}
            min={ex.loadType === 'bodyweight' ? -200 : 0}
            onChange={setWeight}
          />
          <Stepper label="Reps" value={reps} step={1} onChange={setReps} />
          <div>
            <div className="stepper-label">Reps in reserve <span className="faint">· optional</span></div>
            <div className="chips">
              {RIRS.map((r) => (
                <button key={String(r)} className={rir === r ? 'on' : ''} onClick={() => setRir(r)}>
                  {r == null ? '–' : r === 4 ? '4+' : r}
                </button>
              ))}
            </div>
          </div>
          <div className="sticky-bottom"><div>
            <button
              className="btn primary big"
              onClick={() => {
                primeAudio();
                logSet(w.id, exIdx, { weight, reps, rir }, restSec);
                setExtra(false);
              }}
            >
              {Icon.check()} Log set {setIdx + 1}
            </button>
          </div></div>
        </div>
      ) : (
        <div className="stack mt">
          {allDone ? (
            <p className="center muted small">All planned sets logged.</p>
          ) : null}
          <button className="btn primary big" onClick={onNext}>
            {nextName ? `Next: ${nextName}` : 'Finish workout'}
          </button>
          <button className="btn block" onClick={() => setExtra(true)}>{Icon.plus()} Add a set</button>
        </div>
      )}

      <div className="card mt" style={{ padding: '6px 14px' }}>
        {Array.from({ length: Math.max(planned, log.sets.length + (extra ? 1 : 0)) }).map((_, i) => {
          const s = log.sets[i];
          const cur = i === setIdx && showEntry;
          return (
            <div key={i} className="setrow" onClick={() => s && onEdit(i)} style={{ cursor: s ? 'pointer' : 'default' }}>
              <div className={`setno ${s ? 'done' : cur ? 'cur' : ''}`}>{s ? Icon.check(16) : i + 1}</div>
              {s ? (
                <div className="num" style={{ fontWeight: 650 }}>
                  {fmtLoad(s.weight, ex)} × {s.reps}
                  {s.rir != null ? <span className="muted small"> · RIR {s.rir}</span> : null}
                </div>
              ) : (
                <div className={`num ${cur ? '' : 'faint'}`}>
                  {fmtLoad(cur ? weight : lastSet?.weight ?? rec.weight, ex)} × {rec.targetReps[i] ?? log.slot.repMin}
                  {i >= planned ? <span className="faint small"> · extra</span> : null}
                </div>
              )}
              {s ? <span className="faint small">edit</span> : <span />}
            </div>
          );
        })}
      </div>

      <div className="row mt-lg" style={{ gap: 8 }}>
        <FlagChip on={!!log.pain} label="Pain" onClick={() => setExerciseFlag(w.id, exIdx, 'pain', !log.pain)} />
        <FlagChip on={!!log.badForm} label="Form broke down" onClick={() => setExerciseFlag(w.id, exIdx, 'badForm', !log.badForm)} />
        {!exDone && log.sets.length === 0 ? (
          <button className="btn sm ghost faint" style={{ marginLeft: 'auto' }} onClick={() => { setExerciseFlag(w.id, exIdx, 'skipped', true); onNext(); }}>Skip</button>
        ) : null}
      </div>
      <p className="faint tiny" style={{ marginTop: 6 }}>Pain or form flags block weight increases next time.</p>
    </div>
  );
}

function FlagChip({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button className="btn sm" style={on ? { borderColor: 'var(--down)', color: 'var(--down)', background: 'rgba(255,179,92,.08)' } : { color: 'var(--muted)' }} onClick={onClick}>
      {on ? '⚠ ' : ''}{label}
    </button>
  );
}

function RestTimer({ endsAt, total }: { endsAt?: number; total: number }) {
  const now = useNow(250);
  const fired = useRef<number | undefined>(undefined);
  const left = endsAt ? (endsAt - now) / 1000 : 0;
  useEffect(() => {
    if (endsAt && left <= 0 && fired.current !== endsAt && now - endsAt < 5000) {
      fired.current = endsAt;
      beep();
    }
  }, [endsAt, left, now]);
  if (!endsAt || left < -600) return null;
  const over = left <= 0;
  return (
    <div className={`rest mt ${over ? 'over' : ''}`}>
      <div className="grow">
        <div className="muted tiny" style={{ fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase' }}>{over ? 'Rest done. Go.' : 'Rest'}</div>
        <div className="time">{over ? `+${fmtClock(-left)}` : fmtClock(left)}</div>
        <div className="progress" style={{ marginTop: 6 }}><div style={{ width: `${Math.min(100, Math.max(0, (1 - left / total) * 100))}%` }} /></div>
      </div>
      <button className="btn sm" onClick={() => setRest((endsAt ?? Date.now()) + 30_000)}>+30s</button>
      <button className="btn sm" onClick={() => setRest(undefined)}>{over ? 'Hide' : 'Skip'}</button>
    </div>
  );
}

function EditSetSheet({ w, exIdx, setIdx, inc, onClose }: { w: WorkoutLog; exIdx: number; setIdx: number; inc: number; onClose: () => void }) {
  const st = useAppState();
  const log = w.exercises[exIdx];
  const s = log.sets[setIdx];
  const ex = st.exercises[log.exerciseId];
  const [d, setD] = useState<SetLog>({ ...s });
  if (!s) return null;
  return (
    <Sheet onClose={onClose}>
      <h3>Edit set {setIdx + 1}</h3>
      <div className="stack-lg mt">
        <Stepper label={ex?.loadType === 'bodyweight' ? 'Added weight' : 'Weight'} suffix="kg" value={d.weight} step={inc} min={-200} onChange={(weight) => setD({ ...d, weight })} />
        <Stepper label="Reps" value={d.reps} step={1} onChange={(reps) => setD({ ...d, reps })} />
        <div className="chips">
          {RIRS.map((r) => (
            <button key={String(r)} className={(d.rir ?? null) === r ? 'on' : ''} onClick={() => setD({ ...d, rir: r })}>{r == null ? '–' : r === 4 ? '4+' : r}</button>
          ))}
        </div>
        <button className="btn primary big" onClick={() => { editSet(w.id, exIdx, setIdx, d); onClose(); }}>Save</button>
        <button className="btn block danger ghost" onClick={() => { deleteSet(w.id, exIdx, setIdx); onClose(); }}>{Icon.trash()} Delete set</button>
      </div>
      <p className="faint tiny center mt">{fmtNum(d.weight)} kg × {d.reps}</p>
    </Sheet>
  );
}
