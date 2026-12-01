import { useMemo, useRef, useState } from 'react';
import { fmtLoad } from '../engine/progression';
import type { Category, Equipment, ExerciseDef, LoadType, Muscle, Slot, Template } from '../engine/types';
import { setBodyWeight } from '../data/actions';
import { freshState } from '../data/defaults';
import { incrementFor, recommendFor, uid } from '../data/derive';
import { trackId } from '../data/model';
import { exportJson, importJson, logout, pull, replaceState, update, useAppState, useSync } from '../data/store';
import { fmtClock, Icon, NumInput, Sheet, toast } from './kit';

type Sub = null | 'program' | 'exercises' | 'weights' | 'rules';

export function Settings() {
  const st = useAppState();
  const sync = useSync();
  const [sub, setSub] = useState<Sub>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  if (sub === 'program') return <ProgramEditor onBack={() => setSub(null)} />;
  if (sub === 'exercises') return <ExerciseList onBack={() => setSub(null)} />;
  if (sub === 'weights') return <WorkingWeights onBack={() => setSub(null)} />;
  if (sub === 'rules') return <Rules onBack={() => setSub(null)} />;

  const download = () => {
    const blob = new Blob([exportJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `strength-coach-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div>
      <h1>Settings</h1>

      <h2>You</h2>
      <div className="card stack">
        <div className="inline-inputs">
          <div className="field"><label>Body weight (kg)</label><NumInput value={st.settings.bodyWeight} onChange={(v) => v && v > 20 && setBodyWeight(v)} /></div>
          <div className="field"><label>Workouts / week</label><NumInput value={st.settings.weeklyTarget} onChange={(v) => v && update((d) => { d.settings.weeklyTarget = Math.round(v); })} /></div>
        </div>
      </div>

      <h2>Smallest weight increments (kg)</h2>
      <div className="card">
        <div className="grid3">
          {(Object.keys(st.settings.increments) as Equipment[]).map((k) => (
            <div key={k} className="field">
              <label style={{ textTransform: 'capitalize' }}>{k === 'bodyweight' ? 'Added (belt)' : k}</label>
              <NumInput value={st.settings.increments[k]} onChange={(v) => v && v > 0 && update((d) => { d.settings.increments[k] = v; })} />
            </div>
          ))}
        </div>
        <p className="faint tiny mt">Per-exercise overrides (e.g. 5 kg on deadlift) live under Exercises.</p>
      </div>

      <h2>Training</h2>
      <div className="card" style={{ padding: '0 16px' }}>
        <div className="list">
          <NavItem title="Program" sub={st.templates.map((t) => t.name).join(' → ')} onClick={() => setSub('program')} />
          <NavItem title="Working weights" sub="Starting weights and manual adjustments" onClick={() => setSub('weights')} />
          <NavItem title="Exercises" sub={`${Object.keys(st.exercises).length} exercises`} onClick={() => setSub('exercises')} />
          <NavItem title="Progression rules" sub="Compound vs isolation, deload thresholds" onClick={() => setSub('rules')} />
        </div>
      </div>

      <h2>Data</h2>
      <div className="card stack">
        <div className="row between">
          <span className="muted small">Storage</span>
          <span className="small">
            {sync.server ? (
              { synced: 'Synced to server', syncing: 'Syncing…', offline: 'Offline · saved on device', error: 'Sync error · saved on device', login: 'Signed out', local: 'On this device' }[sync.status]
            ) : 'On this device (IndexedDB)'}
          </span>
        </div>
        <div className="grid2">
          <button className="btn" onClick={download}>Export JSON</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>Import JSON</button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              const text = await f.text();
              if (!confirm('Replace all current data with this backup?')) return;
              importJson(text);
              toast('Backup imported');
            } catch (err) {
              alert(`Import failed: ${(err as Error).message}`);
            } finally {
              e.target.value = '';
            }
          }}
        />
        {sync.server ? (
          <div className="grid2">
            <button className="btn" onClick={() => void pull()}>Sync now</button>
            <button className="btn" onClick={() => void logout()}>Sign out</button>
          </div>
        ) : (
          <p className="faint tiny">Data lives in this browser. Export a backup now and then. Add the app to your home screen for the best experience.</p>
        )}
      </div>

      <button
        className="btn block danger ghost mt-lg"
        onClick={() => {
          if (!confirm('Erase ALL data on this device and start over? Export a backup first.')) return;
          if (!confirm('Really erase everything?')) return;
          replaceState({ ...freshState(), updatedAt: new Date().toISOString() });
        }}
      >
        Reset all data
      </button>
      <p className="faint tiny center mt">Strength Coach · v1.0</p>
    </div>
  );
}

const NavItem = ({ title, sub, onClick }: { title: string; sub: string; onClick: () => void }) => (
  <button className="list-item" onClick={onClick}>
    <div className="grow"><div style={{ fontWeight: 600 }}>{title}</div><div className="muted small" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</div></div>
    <span className="chev">{Icon.chevron()}</span>
  </button>
);

const Back = ({ onBack, label = 'Settings' }: { onBack: () => void; label?: string }) => (
  <button className="btn ghost sm" style={{ paddingLeft: 0 }} onClick={onBack}>{Icon.back()} {label}</button>
);

// ---------- program ----------

function ProgramEditor({ onBack }: { onBack: () => void }) {
  const st = useAppState();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = st.templates.find((t) => t.id === openId);
  if (open) return <TemplateEditor tpl={open} onBack={() => setOpenId(null)} />;
  const move = (i: number, dir: -1 | 1) => update((d) => {
    const j = i + dir;
    if (j < 0 || j >= d.templates.length) return;
    [d.templates[i], d.templates[j]] = [d.templates[j], d.templates[i]];
  });
  return (
    <div>
      <Back onBack={onBack} />
      <h1>Program</h1>
      <p className="muted small">Workouts rotate in this order. Missing a day doesn’t skip a workout.</p>
      <div className="stack mt">
        {st.templates.map((t, i) => (
          <div key={t.id} className="card tight row">
            <button className="list-item grow" style={{ padding: 0 }} onClick={() => setOpenId(t.id)}>
              <div className="ex-index">{i + 1}</div>
              <div className="grow">
                <b>{t.name}</b>
                <div className="muted small">{t.slots.map((s) => `${st.exercises[s.exerciseId]?.name ?? '?'} ${s.sets}×${s.repMin}–${s.repMax}`).join(' · ')}</div>
              </div>
            </button>
            <div className="stack" style={{ gap: 2 }}>
              <button className="btn ghost sm" aria-label="move up" onClick={() => move(i, -1)}>↑</button>
              <button className="btn ghost sm" aria-label="move down" onClick={() => move(i, 1)}>↓</button>
            </div>
          </div>
        ))}
      </div>
      <button className="btn block mt" onClick={() => update((d) => {
        d.templates.push({ id: uid(), name: `Workout ${d.templates.length + 1}`, slots: [{ exerciseId: Object.keys(d.exercises)[0], sets: 3, repMin: 6, repMax: 8, restSec: 120 }] });
      })}>{Icon.plus()} Add workout</button>
    </div>
  );
}

function TemplateEditor({ tpl, onBack }: { tpl: Template; onBack: () => void }) {
  const st = useAppState();
  const mut = (fn: (t: Template) => void) => update((d) => {
    const t = d.templates.find((x) => x.id === tpl.id);
    if (t) fn(t);
  });
  const exList = Object.values(st.exercises).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div>
      <Back onBack={onBack} label="Program" />
      <div className="field mt"><label>Name</label><input value={tpl.name} onChange={(e) => mut((t) => { t.name = e.target.value; })} /></div>
      <p className="faint tiny mt">Short mode does exercises 1–2, Minimum does exercise 1. Put the main lift first.</p>
      {tpl.slots.map((s, i) => (
        <div key={i} className="card mt stack">
          <div className="row between">
            <div className="ex-index">{i + 1}</div>
            <div className="row" style={{ gap: 2 }}>
              <button className="btn ghost sm" disabled={i === 0} onClick={() => mut((t) => { [t.slots[i - 1], t.slots[i]] = [t.slots[i], t.slots[i - 1]]; })}>↑</button>
              <button className="btn ghost sm" disabled={i === tpl.slots.length - 1} onClick={() => mut((t) => { [t.slots[i + 1], t.slots[i]] = [t.slots[i], t.slots[i + 1]]; })}>↓</button>
              <button className="btn ghost sm danger" aria-label="remove exercise" onClick={() => mut((t) => { t.slots.splice(i, 1); })}>{Icon.trash()}</button>
            </div>
          </div>
          <select value={s.exerciseId} onChange={(e) => mut((t) => { t.slots[i].exerciseId = e.target.value; })}>
            {exList.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
          <div className="grid2" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
            <SlotNum label="Sets" v={s.sets} on={(v) => mut((t) => { t.slots[i].sets = v; })} />
            <SlotNum label="Min reps" v={s.repMin} on={(v) => mut((t) => { t.slots[i].repMin = v; })} />
            <SlotNum label="Max reps" v={s.repMax} on={(v) => mut((t) => { t.slots[i].repMax = Math.max(v, t.slots[i].repMin); })} />
            <SlotNum label="Rest (s)" v={s.restSec} on={(v) => mut((t) => { t.slots[i].restSec = v; })} />
          </div>
          <p className="faint tiny">Rest {fmtClock(s.restSec)}. Changing the exercise starts a separate progression track; switching back resumes the old one.</p>
        </div>
      ))}
      <button className="btn block mt" onClick={() => mut((t) => { t.slots.push({ exerciseId: exList[0].id, sets: 3, repMin: 8, repMax: 12, restSec: 90 }); })}>{Icon.plus()} Add exercise</button>
      <button className="btn block danger ghost mt-lg" disabled={st.templates.length <= 1} onClick={() => {
        if (!confirm(`Delete ${tpl.name}? History is kept.`)) return;
        update((d) => { d.templates = d.templates.filter((t) => t.id !== tpl.id); });
        onBack();
      }}>Delete workout</button>
    </div>
  );
}

const SlotNum = ({ label, v, on }: { label: string; v: number; on: (v: number) => void }) => (
  <div className="field"><label className="tiny">{label}</label><NumInput value={v} onChange={(n) => n != null && n >= 1 && on(Math.round(n))} /></div>
);

// ---------- exercises ----------

const MUSCLES: Muscle[] = ['chest', 'shoulders', 'triceps', 'back', 'rear delts', 'biceps', 'quads', 'hamstrings', 'glutes', 'calves'];

function ExerciseList({ onBack }: { onBack: () => void }) {
  const st = useAppState();
  const [edit, setEdit] = useState<ExerciseDef | null>(null);
  const list = Object.values(st.exercises).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div>
      <Back onBack={onBack} />
      <h1>Exercises</h1>
      <div className="card mt" style={{ padding: '0 16px' }}>
        <div className="list">
          {list.map((e) => (
            <button key={e.id} className="list-item" onClick={() => setEdit(e)}>
              <div className="grow">
                <b>{e.name}</b>
                <div className="muted small">{e.category} · {e.equipment} · +{incrementFor(st, e)} kg{e.loadType === 'bodyweight' ? ' added' : ''}</div>
              </div>
              <span className="chev">{Icon.chevron()}</span>
            </button>
          ))}
        </div>
      </div>
      <button className="btn block mt" onClick={() => setEdit({ id: '', name: '', category: 'isolation', loadType: 'external', equipment: 'dumbbell', lift: '', muscles: [] })}>{Icon.plus()} New exercise</button>
      {edit ? <ExerciseSheet ex={edit} onClose={() => setEdit(null)} /> : null}
    </div>
  );
}

function ExerciseSheet({ ex, onClose }: { ex: ExerciseDef; onClose: () => void }) {
  const st = useAppState();
  const [d, setD] = useState<ExerciseDef>({ ...ex });
  const liftsList = useMemo(() => [...new Set(Object.values(st.exercises).map((e) => e.lift))], [st.exercises]);
  const isNew = !ex.id;
  const save = () => {
    if (!d.name.trim()) return;
    const id = isNew ? d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + uid().slice(0, 4) : d.id;
    update((s) => { s.exercises[id] = { ...d, id, lift: d.lift || id, name: d.name.trim() }; });
    onClose();
  };
  return (
    <Sheet onClose={onClose}>
      <h3>{isNew ? 'New exercise' : 'Edit exercise'}</h3>
      <div className="stack mt">
        <div className="field"><label>Name</label><input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></div>
        <div className="inline-inputs">
          <div className="field"><label>Type</label>
            <select value={d.category} onChange={(e) => setD({ ...d, category: e.target.value as Category })}><option value="compound">Compound</option><option value="isolation">Isolation</option></select>
          </div>
          <div className="field"><label>Equipment</label>
            <select value={d.equipment} onChange={(e) => setD({ ...d, equipment: e.target.value as Equipment, loadType: (e.target.value === 'bodyweight' ? 'bodyweight' : 'external') as LoadType })}>
              {(['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight'] as Equipment[]).map((q) => <option key={q} value={q}>{q}</option>)}
            </select>
          </div>
        </div>
        <div className="inline-inputs">
          <div className="field"><label>Increment (kg)</label><NumInput value={d.increment} placeholder={`default ${st.settings.increments[d.equipment]}`} onChange={(v) => setD({ ...d, increment: v && v > 0 ? v : undefined })} /></div>
          <div className="field"><label>Strength history</label>
            <select value={d.lift} onChange={(e) => setD({ ...d, lift: e.target.value })}>
              <option value="">Own history</option>
              {liftsList.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
        </div>
        <div className="field"><label>Muscles (first = primary)</label>
          <div className="row wrap" style={{ gap: 6 }}>
            {MUSCLES.map((m) => {
              const on = d.muscles.includes(m);
              return <button key={m} className="pill" style={on ? { borderColor: 'var(--accent)', color: 'var(--text)' } : { color: 'var(--muted)' }} onClick={() => setD({ ...d, muscles: on ? d.muscles.filter((x) => x !== m) : [...d.muscles, m] })}>{m}</button>;
            })}
          </div>
        </div>
        <button className="btn primary big" disabled={!d.name.trim()} onClick={save}>Save</button>
      </div>
    </Sheet>
  );
}

// ---------- working weights ----------

function WorkingWeights({ onBack }: { onBack: () => void }) {
  const st = useAppState();
  const [edit, setEdit] = useState<{ tpl: Template; slot: Slot } | null>(null);
  const now = new Date();
  return (
    <div>
      <Back onBack={onBack} />
      <h1>Working weights</h1>
      <p className="muted small">Heavy and volume days progress independently. Set a weight here to override the next recommendation; progression continues from your next logged session.</p>
      {st.templates.map((t) => (
        <div key={t.id}>
          <h2>{t.name}</h2>
          <div className="card" style={{ padding: '0 16px' }}>
            <div className="list">
              {t.slots.map((s, i) => {
                const ex = st.exercises[s.exerciseId];
                if (!ex) return null;
                const rec = recommendFor(st, t, s, now);
                return (
                  <button key={i} className="list-item" onClick={() => setEdit({ tpl: t, slot: s })}>
                    <div className="grow"><b>{ex.name}</b><div className="muted small">{s.sets} × {s.repMin}–{s.repMax}</div></div>
                    <span className="num" style={{ fontWeight: 700 }}>{fmtLoad(rec.weight, ex)}</span>
                    <span className="chev">{Icon.chevron()}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ))}
      {edit ? <WeightSheet tpl={edit.tpl} slot={edit.slot} onClose={() => setEdit(null)} /> : null}
    </div>
  );
}

function WeightSheet({ tpl, slot, onClose }: { tpl: Template; slot: Slot; onClose: () => void }) {
  const st = useAppState();
  const ex = st.exercises[slot.exerciseId];
  const tid = trackId(tpl.id, slot.exerciseId);
  const cfg = st.tracks[tid] ?? {};
  const rec = recommendFor(st, tpl, slot, new Date());
  const [w, setW] = useState<number | undefined>(rec.weight);
  const [initW, setInitW] = useState(cfg.initialWeight);
  const [initR, setInitR] = useState(cfg.initialReps);
  return (
    <Sheet onClose={onClose}>
      <h3>{tpl.name} · {ex.name}</h3>
      <p className="reason mt">{rec.reason}</p>
      <div className="stack mt">
        <div className="field"><label>Next working weight (kg{ex.loadType === 'bodyweight' ? ', added' : ''})</label><NumInput value={w} onChange={setW} /></div>
        <button className="btn primary block" disabled={w == null} onClick={() => {
          update((d) => { d.tracks[tid] = { ...d.tracks[tid], override: { weight: w!, date: new Date().toISOString() } }; });
          toast('Working weight set');
          onClose();
        }}>Use this weight next time</button>
        {cfg.override ? <button className="btn block" onClick={() => { update((d) => { delete d.tracks[tid].override; }); onClose(); }}>Clear manual override</button> : null}
        <h2 style={{ marginTop: 12 }}>Starting point (used before any history)</h2>
        <div className="inline-inputs">
          <div className="field"><label>Weight</label><NumInput value={initW} onChange={setInitW} /></div>
          <div className="field"><label>Expected reps</label><NumInput value={initR} onChange={setInitR} /></div>
        </div>
        <button className="btn block" onClick={() => { update((d) => { d.tracks[tid] = { ...d.tracks[tid], initialWeight: initW, initialReps: initR, source: undefined }; }); onClose(); }}>Save starting point</button>
      </div>
    </Sheet>
  );
}

// ---------- rules ----------

function Rules({ onBack }: { onBack: () => void }) {
  const st = useAppState();
  const p = st.settings.progression;
  const set = (fn: (x: typeof p) => void) => update((d) => fn(d.settings.progression));
  return (
    <div>
      <Back onBack={onBack} />
      <h1>Progression rules</h1>
      <p className="muted small">Double progression: reach the top of the rep range on every set, then the weight goes up by the smallest increment.</p>
      {(['compound', 'isolation'] as const).map((k) => (
        <div key={k}>
          <h2>{k}</h2>
          <div className="card inline-inputs">
            <div className="field"><label>Sessions at top before increase</label><NumInput value={p[k].confirmSessions} onChange={(v) => v && v >= 1 && set((x) => { x[k].confirmSessions = Math.round(v); })} /></div>
            <div className="field"><label>Min RIR to count</label><NumInput value={p[k].minRir} onChange={(v) => v != null && v >= 0 && set((x) => { x[k].minRir = Math.round(v); })} /></div>
          </div>
        </div>
      ))}
      <h2>When reps fall short</h2>
      <div className="card inline-inputs">
        <div className="field"><label>Missed sessions before reduce</label><NumInput value={p.missesBeforeReduce} onChange={(v) => v && v >= 2 && set((x) => { x.missesBeforeReduce = Math.round(v); })} /></div>
        <div className="field"><label>Reduce by (%)</label><NumInput value={Math.round(p.reduceFraction * 100)} onChange={(v) => v && v > 0 && v < 50 && set((x) => { x.reduceFraction = v / 100; })} /></div>
      </div>
      <p className="faint tiny mt">Never reduced after a single bad session. Missing or skipped sets never count as misses. Pain or technique flags always block increases. Breaks of 2+ weeks ease you back in (−5% / −10% / −20% at 2 / 4 / 8 weeks).</p>
    </div>
  );
}
