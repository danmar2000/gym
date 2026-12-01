import { useRef, useState } from 'react';
import type { Equipment } from '../engine/types';
import { EXAMPLE_GOALS, LIFT_NAMES } from '../data/defaults';
import { liftName } from '../data/derive';
import { KEY_LIFTS, seedTracks } from '../data/seed';
import { fmtLoad } from '../engine/progression';
import { uid } from '../data/derive';
import { trackId } from '../data/model';
import { importJson, update, useAppState } from '../data/store';
import { Icon, NumInput } from './kit';

interface DraftGoal { lift: string; weight?: number; reps?: number; targetDate?: string; on: boolean }

export function Onboarding() {
  const st = useAppState();
  const [step, setStep] = useState(0);
  const [bw, setBw] = useState<number | undefined>(undefined);
  const [inc, setInc] = useState(st.settings.increments);
  const [refs, setRefs] = useState<Record<string, { w?: number; r?: number }>>({});
  const seeded = seedTracks(
    st.templates,
    st.exercises,
    Object.fromEntries(Object.entries(refs).map(([k, v]) => [k, v.w != null && v.r ? { weight: v.w, reps: v.r } : undefined])),
    bw ?? st.settings.bodyWeight,
    (ex) => ex.increment ?? inc[ex.equipment] ?? 2.5,
    (lift) => liftName(st, lift),
  );
  const [goals, setGoals] = useState<DraftGoal[]>(EXAMPLE_GOALS.map((g) => ({ ...g, on: false })));
  const fileRef = useRef<HTMLInputElement>(null);

  const finish = () => {
    update((d) => {
      d.settings.bodyWeight = bw ?? d.settings.bodyWeight;
      d.settings.increments = inc;
      d.bodyWeightLog = [{ date: new Date().toISOString().slice(0, 10), weight: d.settings.bodyWeight }];
      for (const [tid, v] of Object.entries(seeded)) d.tracks[tid] = { ...d.tracks[tid], ...v };
      const now = new Date().toISOString();
      d.goals = goals.filter((g) => g.on && g.weight && g.reps).map((g) => ({
        id: uid(), lift: g.lift, weight: g.weight!, reps: g.reps!, targetDate: g.targetDate || undefined, createdAt: now,
      }));
      d.setupDone = true;
    });
  };

  const allTracks = st.templates.flatMap((t) => t.slots.map((s) => trackId(t.id, s.exerciseId)));
  const missing = allTracks.filter((tid) => !seeded[tid]).length;
  const [preview, setPreview] = useState(false);

  return (
    <div style={{ paddingBottom: 100 }}>
      <div className="dots" style={{ marginBottom: 20 }}>
        {[0, 1, 2].map((i) => <span key={i} className={i < step ? 'done' : i === step ? 'cur' : ''} />)}
      </div>

      {step === 0 ? (
        <div className="stack-lg">
          <div className="logo" style={{ width: 52, height: 52, borderRadius: 16 }}>{Icon.today()}</div>
          <div>
            <h1>Strength Coach</h1>
            <p className="muted">Open the app, see exactly what to lift, log it in a tap. Weights adjust automatically from how your sets actually went.</p>
          </div>
          <div className="card stack">
            <div className="field"><label>Body weight (kg)</label><NumInput value={bw} onChange={setBw} placeholder="80" /></div>
            <div>
              <div className="muted small" style={{ fontWeight: 600, marginBottom: 6 }}>Smallest weight jumps available (kg)</div>
              <div className="grid3">
                {(Object.keys(inc) as Equipment[]).map((k) => (
                  <div key={k} className="field">
                    <label className="tiny" style={{ textTransform: 'capitalize' }}>{k === 'bodyweight' ? 'Pull-up belt' : k}</label>
                    <NumInput value={inc[k]} onChange={(v) => v && v > 0 && setInc({ ...inc, [k]: v })} />
                  </div>
                ))}
              </div>
              <p className="faint tiny mt">Barbell 2.5 = 1.25 kg plates on each side. Deadlift uses 5 kg by default; change it under Settings → Exercises.</p>
            </div>
          </div>
          <button className="link small" onClick={() => fileRef.current?.click()}>Restore from a backup instead</button>
          <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try { importJson(await f.text()); } catch (err) { alert(`Import failed: ${(err as Error).message}`); }
          }} />
        </div>
      ) : null}

      {step === 1 ? (
        <div>
          <h1>Your main lifts</h1>
          <p className="muted small">Enter a recent set you could do for each lift, e.g. 80 kg × 5. No max testing. Every other starting weight (heavy and volume days, accessories) is worked out from these, on the conservative side. Leave a lift blank if you’re unsure.</p>
          <div className="card mt" style={{ padding: '4px 14px' }}>
            <div className="slot-row faint tiny" style={{ padding: '6px 0 0' }}><span /><span className="center">kg</span><span className="center">reps</span></div>
            {KEY_LIFTS.map((k) => {
              const v = refs[k.lift] ?? {};
              return (
                <div key={k.lift} className="slot-row">
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>{k.name}</div>
                    {k.hint !== 'kg' ? <div className="faint tiny">{k.hint}, 0 = bodyweight</div> : null}
                  </div>
                  <NumInput ariaLabel={`${k.name} weight`} value={v.w} placeholder={k.placeholder[0]} onChange={(w) => setRefs({ ...refs, [k.lift]: { ...v, w } })} />
                  <NumInput ariaLabel={`${k.name} reps`} value={v.r} placeholder={k.placeholder[1]} onChange={(r) => setRefs({ ...refs, [k.lift]: { ...v, r } })} />
                </div>
              );
            })}
          </div>
          {Object.keys(seeded).length ? (
            <>
              <button className="link small mt" onClick={() => setPreview(!preview)}>{preview ? 'Hide' : 'Show'} the starting weights this gives ({Object.keys(seeded).length})</button>
              {preview ? (
                <div className="stack">
                  {st.templates.map((t) => (
                    <div key={t.id} className="card tight">
                      <b className="small">{t.name}</b>
                      {t.slots.map((s) => {
                        const ex = st.exercises[s.exerciseId];
                        const sd = seeded[trackId(t.id, s.exerciseId)];
                        return (
                          <div key={s.exerciseId} className="row between small" style={{ marginTop: 4 }}>
                            <span className="muted">{ex?.name}</span>
                            <span className="num">{sd && ex ? `${fmtLoad(sd.initialWeight!, ex)} × ${s.repMin}` : <span className="faint">set on first workout</span>}</span>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}
          {missing && Object.keys(seeded).length ? <p className="faint small mt">{missing} exercises without an estimate. You’ll set them on your first workout.</p> : null}
          <p className="faint tiny mt">Everything self-corrects after the first session, because the app always uses the weight you actually lift. You can also adjust under Settings → Working weights.</p>
        </div>
      ) : null}

      {step === 2 ? (
        <div>
          <h1>Strength goals</h1>
          <p className="muted small">Optional. Pick what you’re working toward and adjust the numbers. Progress is estimated from normal working sets.</p>
          <div className="stack mt">
            {goals.map((g, i) => (
              <div key={i} className="card stack" style={{ opacity: g.on ? 1 : 0.6 }}>
                <div className="toggle" style={{ minHeight: 32 }}>
                  <b>{LIFT_NAMES[g.lift] ?? g.lift}</b>
                  <button role="switch" aria-checked={g.on} aria-label={`goal ${g.lift}`} className={`switch${g.on ? ' on' : ''}`} onClick={() => setGoals(goals.map((x, j) => (j === i ? { ...x, on: !x.on } : x)))} />
                </div>
                {g.on ? (
                  <div className="grid3">
                    <div className="field"><label className="tiny">{g.lift === 'pullup' ? '+kg' : 'kg'}</label><NumInput value={g.weight} onChange={(v) => setGoals(goals.map((x, j) => (j === i ? { ...x, weight: v } : x)))} /></div>
                    <div className="field"><label className="tiny">reps</label><NumInput value={g.reps} onChange={(v) => setGoals(goals.map((x, j) => (j === i ? { ...x, reps: v } : x)))} /></div>
                    <div className="field"><label className="tiny">by (optional)</label><input type="date" style={{ padding: '8px 6px', fontSize: 13 }} value={g.targetDate ?? ''} onChange={(e) => setGoals(goals.map((x, j) => (j === i ? { ...x, targetDate: e.target.value } : x)))} /></div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="sticky-bottom" style={{ bottom: 0, paddingBottom: 'calc(12px + var(--safe-b))' }}>
        <div className="row">
          {step > 0 ? <button className="btn big" style={{ width: 110 }} onClick={() => setStep(step - 1)}>Back</button> : null}
          <button className="btn primary big grow" onClick={() => (step < 2 ? setStep(step + 1) : finish())}>
            {step < 2 ? 'Continue' : 'Start training'}
          </button>
        </div>
      </div>
    </div>
  );
}
