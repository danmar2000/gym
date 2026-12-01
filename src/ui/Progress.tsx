import { useMemo, useState } from 'react';
import { fmtLoad, fmtNum } from '../engine/progression';
import { e1rmSeries, goalProgress, type Goal } from '../engine/strength';
import { weekStart } from '../engine/plan';
import type { Muscle } from '../engine/types';
import { liftLoadType, liftName, lifts, liftSets, muscleSets, nextTemplate, recentPRs, uid, weeklyCounts, workoutsInWeek } from '../data/derive';
import { update, useAppState } from '../data/store';
import { fmtDate, Icon, LineChart, NumInput, relDays, Sheet } from './kit';

export function Progress() {
  const st = useAppState();
  const now = useMemo(() => new Date(), [st]);
  const weeks = weeklyCounts(st, now, 8);
  const thisWeek = workoutsInWeek(st, now);
  const target = st.settings.weeklyTarget;
  // Consecutive completed weeks hitting the target (current week counts only once hit).
  let streak = 0;
  for (let i = weeks.length - 1; i >= 0; i--) {
    if (weeks[i].count >= target) streak++;
    else if (i === weeks.length - 1) continue;
    else break;
  }
  const last4 = weeks.slice(-5, -1).reduce((a, w) => a + w.count, 0);
  const prs = recentPRs(st, 30, now).slice(0, 6);
  const next = nextTemplate(st);
  const [editGoal, setEditGoal] = useState<Goal | 'new' | null>(null);

  return (
    <div>
      <h1>Progress</h1>

      <div className="grid2 mt">
        <div className="stat">
          <div className="v">{thisWeek}<span className="muted small"> / {target}</span></div>
          <div className="l">Workouts this week</div>
          <div className="progress" style={{ marginTop: 8 }}><div style={{ width: `${Math.min(100, (thisWeek / target) * 100)}%` }} /></div>
        </div>
        <div className="stat">
          <div className="v">{streak}<span className="muted small"> wk</span></div>
          <div className="l">Weeks on target · {fmtNum(Math.round((last4 / 4) * 10) / 10)}/wk avg</div>
        </div>
      </div>

      <div className="card mt">
        <div className="row between"><span className="muted small" style={{ fontWeight: 600 }}>Consistency · last 8 weeks</span><span className="faint tiny">target {target}</span></div>
        <div className="weeks mt">
          {weeks.map((w, i) => (
            <div key={i} className="w">
              <div className={`b ${w.count >= target ? 'hit' : ''}`} style={{ height: `${Math.max(6, Math.min(100, (w.count / Math.max(target, 6)) * 100))}%` }} />
              <span className="faint tiny num">{w.count}</span>
            </div>
          ))}
        </div>
      </div>

      {next ? (
        <div className="card tight mt row between">
          <span className="muted small">Up next</span>
          <b>{next.name}</b>
        </div>
      ) : null}

      <div className="row between"><h2>Goals</h2><button className="link small" onClick={() => setEditGoal('new')}>{Icon.plus()}</button></div>
      <div className="stack">
        {st.goals.length === 0 ? (
          <div className="card empty">
            No goals yet.
            <div className="mt"><button className="btn sm" onClick={() => setEditGoal('new')}>Add a strength goal</button></div>
          </div>
        ) : st.goals.map((g) => <GoalCard key={g.id} goal={g} now={now} onEdit={() => setEditGoal(g)} />)}
      </div>

      <h2>Strength over time</h2>
      <StrengthChart />

      <h2>Recent records</h2>
      <div className="card">
        {prs.length === 0 ? <p className="muted small">Records show up here as you beat previous bests. Your first session on each lift sets the baseline.</p> : (
          <div className="stack">
            {prs.map((p, i) => (
              <div key={i} className="row">
                <span style={{ color: 'var(--accent)' }}>{Icon.trophy()}</span>
                <div className="grow"><b>{p.name}</b> <span className="num">{fmtLoad(p.weight, p)} × {p.reps}</span></div>
                <span className="faint small">{relDays(p.date, now)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <h2>Sets per muscle · this week</h2>
      <MuscleVolume />

      {editGoal ? <GoalSheet goal={editGoal === 'new' ? null : editGoal} onClose={() => setEditGoal(null)} /> : null}
    </div>
  );
}

function GoalCard({ goal, now, onEdit }: { goal: Goal; now: Date; onEdit: () => void }) {
  const st = useAppState();
  const [open, setOpen] = useState(false);
  const loadType = liftLoadType(st, goal.lift);
  const sets = liftSets(st, goal.lift);
  const p = goalProgress(goal, sets, now);
  const f = (v: number) => fmtLoad(Math.round(v * 10) / 10, { loadType });
  const label = `${liftName(st, goal.lift)} · ${f(goal.weight)} × ${goal.reps}`;
  return (
    <div className="card">
      <button className="list-item" style={{ padding: 0 }} onClick={() => setOpen(!open)}>
        <div className="grow">
          <div className="row between">
            <b>{label}</b>
            {p.achieved ? <span className="badge up">Achieved</span> : <span className="num" style={{ fontWeight: 700 }}>{Math.round(p.percent)}%</span>}
          </div>
          <div className="progress" style={{ marginTop: 10 }}><div style={{ width: `${p.percent}%` }} /></div>
          <div className="row between muted small num" style={{ marginTop: 8 }}>
            <span>Now ~{p.current != null ? f(p.current) : '–'} × {goal.reps} <span className="faint">est.</span></span>
            <span>{goal.targetDate ? `by ${fmtDate(goal.targetDate, { month: 'short', year: 'numeric' })}` : ''}</span>
          </div>
        </div>
      </button>
      {open ? (
        <div className="stack mt">
          <div className="grid2">
            <Mini label="Starting point" value={p.start != null ? `${f(p.start)} × ${goal.reps}` : '–'} hint="estimated" />
            <Mini label="Current" value={p.current != null ? `${f(p.current)} × ${goal.reps}` : '–'} hint="estimated, last 3 wks" />
            <Mini label="Best actual set" value={p.verifiedBest ? `${f(p.verifiedBest.weight)} × ${p.verifiedBest.reps}` : '–'} hint={p.verifiedBest ? `verified · ${fmtDate(p.verifiedBest.date, { month: 'short', day: 'numeric' })}` : 'verified'} />
            <Mini label="Estimated 1RM" value={p.e1rm != null ? `${fmtNum(Math.round(p.e1rm * 2) / 2)} kg` : '–'} hint={loadType === 'bodyweight' ? 'incl. body weight' : 'from working sets'} />
          </div>
          <div>
            <div className="muted tiny" style={{ marginBottom: 6, fontWeight: 600 }}>Milestones</div>
            <div className="milestones">
              {p.milestones.map((m) => <span key={m.value} className={`ms ${m.reached ? 'on' : ''}`}>{m.reached ? '✓ ' : ''}{f(m.value)}</span>)}
            </div>
          </div>
          <LineChart points={p.series} target={goal.weight} format={(v) => fmtNum(Math.round(v))} />
          <p className="faint tiny">Estimated {goal.reps === 1 ? '1RM' : `${goal.reps}-rep max`} from your working sets. A goal counts as achieved only when you actually lift it.</p>
          <TrendText p={p} />
          <button className="btn sm" onClick={onEdit}>Edit goal</button>
        </div>
      ) : null}
    </div>
  );
}

function TrendText({ p }: { p: ReturnType<typeof goalProgress> }) {
  const t = p.trend;
  const m = (iso: string) => fmtDate(iso, { month: 'short', year: 'numeric' });
  let text: string;
  if (p.achieved) text = 'Goal achieved. Time to set the next one.';
  else if (p.current != null && p.current >= p.milestones[p.milestones.length - 1].value) text = 'Your estimated strength is already at the goal. Try it on a fresh day. It counts once you actually lift it.';
  else if (t.status === 'insufficient') text = 'A target date estimate appears after about 4 sessions over 3+ weeks.';
  else if (t.status === 'flat') text = 'No upward trend in the last few months yet. Keep stacking sessions; the plan won’t force heavier weights to hit a date.';
  else if (t.status === 'reached') text = 'Your estimate is at the goal. Consider testing it when you feel fresh.';
  else {
    text = `At your recent rate (~${fmtNum(Math.round(t.perWeek! * 10) / 10)} kg/week), likely between ${m(t.earliest!)} and ${m(t.latest!)}. Progress usually slows as you get closer.`;
    if (p.onTrack === true) text += ' On track for your target date.';
    if (p.onTrack === false) text += ' Behind your target date. That’s fine: weights won’t be rushed to meet it.';
  }
  return <p className="reason">{text}</p>;
}

const Mini = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <div style={{ background: 'var(--surface-2)', borderRadius: 12, padding: '10px 12px' }}>
    <div className="muted tiny" style={{ fontWeight: 600 }}>{label}</div>
    <div className="num" style={{ fontWeight: 700, marginTop: 2 }}>{value}</div>
    {hint ? <div className="faint tiny">{hint}</div> : null}
  </div>
);

function StrengthChart() {
  const st = useAppState();
  const all = lifts(st).filter((l) => l.category === 'compound');
  const withData = all.filter((l) => liftSets(st, l.lift).length);
  const [sel, setSel] = useState<string | null>(null);
  const lift = sel ?? withData[0]?.lift ?? all[0]?.lift;
  const series = lift ? e1rmSeries(liftSets(st, lift)) : [];
  const lt = lift ? liftLoadType(st, lift) : 'external';
  return (
    <div className="card">
      <div className="row wrap" style={{ gap: 6 }}>
        {all.map((l) => (
          <button key={l.lift} className="pill" style={l.lift === lift ? { borderColor: 'var(--accent)', color: 'var(--text)' } : { color: 'var(--muted)' }} onClick={() => setSel(l.lift)}>
            {l.name}
          </button>
        ))}
      </div>
      <div className="mt"><LineChart points={series} /></div>
      <p className="faint tiny">Estimated 1RM per session{lt === 'bodyweight' ? ', including body weight' : ''}. Heavy and volume days both count.</p>
    </div>
  );
}

const MUSCLES: Muscle[] = ['chest', 'shoulders', 'triceps', 'back', 'rear delts', 'biceps', 'quads', 'hamstrings', 'glutes', 'calves'];

function MuscleVolume() {
  const st = useAppState();
  const since = weekStart(new Date());
  const m = muscleSets(st, since);
  const max = Math.max(10, ...Object.values(m));
  return (
    <div className="card stack" style={{ gap: 6 }}>
      {MUSCLES.map((k) => (
        <div key={k} className="hbar">
          <span className="muted" style={{ textTransform: 'capitalize' }}>{k}</span>
          <div className="track"><div className="fill" style={{ width: `${((m[k] ?? 0) / max) * 100}%` }} /></div>
          <span className="num faint" style={{ textAlign: 'right' }}>{fmtNum(m[k] ?? 0)}</span>
        </div>
      ))}
      <p className="faint tiny">Primary muscle = 1 set, secondary = ½.</p>
    </div>
  );
}

export function GoalSheet({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  const st = useAppState();
  const options = lifts(st).filter((l) => l.category === 'compound');
  const [lift, setLift] = useState(goal?.lift ?? options[0]?.lift ?? 'bench');
  const [weight, setWeight] = useState<number | undefined>(goal?.weight);
  const [reps, setReps] = useState<number | undefined>(goal?.reps ?? 1);
  const [date, setDate] = useState(goal?.targetDate ?? '');
  const bw = liftLoadType(st, lift) === 'bodyweight';
  const save = () => {
    if (!weight || !reps) return;
    update((d) => {
      if (goal) {
        const g = d.goals.find((x) => x.id === goal.id);
        if (g) Object.assign(g, { lift, weight, reps, targetDate: date || undefined });
      } else {
        const now = new Date();
        const p = goalProgress({ id: '', lift, weight, reps, createdAt: now.toISOString() }, liftSets(d, lift), now);
        d.goals.push({ id: uid(), lift, weight, reps, targetDate: date || undefined, createdAt: now.toISOString(), start: p.current ?? undefined });
      }
    });
    onClose();
  };
  return (
    <Sheet onClose={onClose}>
      <h3>{goal ? 'Edit goal' : 'New goal'}</h3>
      <div className="stack mt">
        <div className="field">
          <label>Lift</label>
          <select value={lift} onChange={(e) => setLift(e.target.value)}>
            {options.map((l) => <option key={l.lift} value={l.lift}>{l.name}</option>)}
          </select>
        </div>
        <div className="inline-inputs">
          <div className="field"><label>{bw ? 'Added weight (kg)' : 'Weight (kg)'}</label><NumInput value={weight} onChange={setWeight} placeholder={bw ? '25' : '100'} /></div>
          <div className="field"><label>Reps</label><NumInput value={reps} onChange={setReps} placeholder="1" /></div>
        </div>
        <div className="field"><label>Target date (optional)</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <button className="btn primary big" disabled={!weight || !reps} onClick={save}>Save goal</button>
        {goal ? (
          <button className="btn block danger ghost" onClick={() => { update((d) => { d.goals = d.goals.filter((g) => g.id !== goal.id); }); onClose(); }}>Delete goal</button>
        ) : null}
      </div>
    </Sheet>
  );
}
