import { useState } from 'react';
import { fmtLoad } from '../engine/progression';
import { doneWorkouts } from '../data/derive';
import type { WorkoutLog } from '../data/model';
import { update, useAppState } from '../data/store';
import { fmtDate, Icon, NumInput, Switch, toast } from './kit';
import { summarizeSets } from './Today';

export function History() {
  const st = useAppState();
  const [openId, setOpenId] = useState<string | null>(null);
  const list = doneWorkouts(st).reverse();
  const open = st.workouts.find((w) => w.id === openId);
  if (open) return <WorkoutEditor w={open} onBack={() => setOpenId(null)} />;

  return (
    <div>
      <h1>History</h1>
      <p className="muted small">{list.length} workouts logged. Tap one to view or correct it. Recommendations update automatically.</p>
      <div className="card mt" style={{ padding: '0 16px' }}>
        {list.length === 0 ? <div className="empty">Your completed workouts will appear here.</div> : (
          <div className="list">
            {list.map((w) => (
              <button key={w.id} className="list-item" onClick={() => setOpenId(w.id)}>
                <div className="grow">
                  <div className="row" style={{ gap: 8 }}>
                    <b>{w.templateName}</b>
                    {w.mode !== 'full' ? <span className="badge hold">{w.mode}</span> : null}
                    {w.lighter ? <span className="badge down">lighter</span> : null}
                  </div>
                  <div className="muted small">{fmtDate(w.date)} · {w.exercises.reduce((a, e) => a + e.sets.length, 0)} sets</div>
                  <div className="faint small num" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {w.exercises.filter((e) => e.sets.length).map((e) => `${st.exercises[e.exerciseId]?.name ?? '?'} ${summarizeSets(e.sets)}`).join(' / ')}
                  </div>
                </div>
                <span className="chev">{Icon.chevron()}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function WorkoutEditor({ w, onBack }: { w: WorkoutLog; onBack: () => void }) {
  const st = useAppState();
  const mut = (fn: (x: WorkoutLog) => void) =>
    update((d) => {
      const x = d.workouts.find((y) => y.id === w.id);
      if (x) fn(x);
    });

  return (
    <div>
      <button className="btn ghost sm" style={{ paddingLeft: 0 }} onClick={onBack}>{Icon.back()} History</button>
      <h1>{w.templateName}</h1>
      <div className="field mt">
        <label>Date & time</label>
        <input
          type="datetime-local"
          value={toLocalInput(w.date)}
          onChange={(e) => {
            if (!e.target.value) return;
            const nd = new Date(e.target.value).toISOString();
            mut((x) => {
              const shift = new Date(nd).getTime() - new Date(x.date).getTime();
              x.date = nd;
              if (x.finishedAt) x.finishedAt = new Date(new Date(x.finishedAt).getTime() + shift).toISOString();
            });
          }}
        />
      </div>
      <div className="grid2 mt">
        <div className="field">
          <label>Body weight (kg)</label>
          <NumInput value={w.bodyWeight} onChange={(v) => v && mut((x) => { x.bodyWeight = v; })} />
        </div>
        <div className="field">
          <label>Lighter session</label>
          <div className="toggle" style={{ minHeight: 48 }}><span className="muted small">Ignored by progression</span><Switch on={w.lighter} onChange={(v) => mut((x) => { x.lighter = v; })} label="Lighter session" /></div>
        </div>
      </div>

      {w.exercises.map((e, ei) => {
        const ex = st.exercises[e.exerciseId];
        return (
          <div key={ei}>
            <h2>{ex?.name ?? e.exerciseId} <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>· {e.slot.sets} × {e.slot.repMin}–{e.slot.repMax}</span></h2>
            <div className="card">
              {e.sets.length === 0 ? <p className="muted small">Not performed{e.skipped ? ' (skipped)' : ''}.</p> : null}
              {e.sets.map((s, si) => (
                <div key={si} className="row" style={{ gap: 6, padding: '4px 0' }}>
                  <span className="setno done" style={{ flex: 'none' }}>{si + 1}</span>
                  <div className="grow"><NumInput ariaLabel="weight" value={s.weight} onChange={(v) => v != null && mut((x) => { x.exercises[ei].sets[si].weight = v; })} /></div>
                  <span className="faint">×</span>
                  <div style={{ width: 64 }}><NumInput ariaLabel="reps" value={s.reps} onChange={(v) => v != null && mut((x) => { x.exercises[ei].sets[si].reps = Math.round(v); })} /></div>
                  <div style={{ width: 58 }}><NumInput ariaLabel="RIR" placeholder="RIR" value={s.rir ?? undefined} onChange={(v) => mut((x) => { x.exercises[ei].sets[si].rir = v ?? null; })} /></div>
                  <button className="btn ghost sm" style={{ padding: '0 6px' }} aria-label="delete set" onClick={() => mut((x) => { x.exercises[ei].sets.splice(si, 1); })}>{Icon.trash()}</button>
                </div>
              ))}
              <div className="row mt wrap" style={{ gap: 8 }}>
                <button className="btn sm" onClick={() => mut((x) => {
                  const last = x.exercises[ei].sets.at(-1);
                  x.exercises[ei].sets.push({ weight: last?.weight ?? e.recommended.weight, reps: last?.reps ?? e.slot.repMin, rir: null });
                  x.exercises[ei].skipped = undefined;
                })}>{Icon.plus()} Set</button>
                <button className="btn sm" style={e.pain ? { color: 'var(--down)', borderColor: 'var(--down)' } : {}} onClick={() => mut((x) => { x.exercises[ei].pain = !e.pain || undefined; })}>Pain</button>
                <button className="btn sm" style={e.badForm ? { color: 'var(--down)', borderColor: 'var(--down)' } : {}} onClick={() => mut((x) => { x.exercises[ei].badForm = !e.badForm || undefined; })}>Form</button>
              </div>
              <p className="faint tiny mt">Recommended was {ex ? fmtLoad(e.recommended.weight, ex) : e.recommended.weight} × {e.recommended.targetReps.join(', ')}</p>
            </div>
          </div>
        );
      })}

      <button
        className="btn block danger ghost mt-lg"
        onClick={() => {
          if (!confirm('Delete this workout permanently?')) return;
          update((d) => { d.workouts = d.workouts.filter((x) => x.id !== w.id); });
          toast('Workout deleted');
          onBack();
        }}
      >
        {Icon.trash()} Delete workout
      </button>
    </div>
  );
}
