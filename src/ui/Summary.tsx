import { fmtLoad, fmtNum } from '../engine/progression';
import { nextTemplate, prsInWorkout, recommendFor } from '../data/derive';
import { useAppState } from '../data/store';
import { ActionBadge, fmtClock, Icon } from './kit';

export function Summary({ workoutId, onDone }: { workoutId: string; onDone: () => void }) {
  const st = useAppState();
  const w = st.workouts.find((x) => x.id === workoutId);
  if (!w) return <div className="empty"><button className="btn" onClick={onDone}>Done</button></div>;
  const tpl = st.templates.find((t) => t.id === w.templateId);
  const now = new Date();
  const sets = w.exercises.reduce((a, e) => a + e.sets.length, 0);
  const volume = w.exercises.reduce((a, e) => a + e.sets.reduce((b, s) => b + s.weight * s.reps, 0), 0);
  const dur = w.finishedAt ? (new Date(w.finishedAt).getTime() - new Date(w.date).getTime()) / 1000 : 0;
  const prs = prsInWorkout(st, w);
  const next = nextTemplate(st);

  return (
    <div>
      <div className="center" style={{ paddingTop: 24 }}>
        <div className="logo" style={{ margin: '0 auto', width: 56, height: 56, borderRadius: 18 }}>{Icon.check(30)}</div>
        <h1 className="mt">Workout done</h1>
        <p className="muted">{w.templateName}{w.mode !== 'full' ? ` · ${w.mode}` : ''}. It counts.</p>
      </div>

      <div className="grid3 mt-lg">
        <div className="stat"><div className="v">{fmtClock(dur).replace(/:\d\d$/, '')}<span className="small muted">m</span></div><div className="l">Duration</div></div>
        <div className="stat"><div className="v">{sets}</div><div className="l">Sets</div></div>
        <div className="stat"><div className="v">{fmtNum(Math.round(volume / 100) / 10)}<span className="small muted">t</span></div><div className="l">Volume</div></div>
      </div>

      {prs.length ? (
        <>
          <h2>Personal records</h2>
          <div className="card stack">
            {prs.map((p, i) => (
              <div key={i} className="row">
                <span style={{ color: 'var(--accent)' }}>{Icon.trophy()}</span>
                <div className="grow"><b>{p.name}</b> <span className="num">{fmtLoad(p.weight, p)} × {p.reps}</span></div>
                <span className="muted small">{p.reps}-rep best</span>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {tpl ? (
        <>
          <h2>Next {tpl.name}</h2>
          <div className="card stack">
            {tpl.slots.map((slot, i) => {
              const ex = st.exercises[slot.exerciseId];
              if (!ex) return null;
              const rec = recommendFor(st, tpl, slot, now);
              return (
                <div key={i}>
                  <div className="row between">
                    <b>{ex.name}</b>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="num" style={{ fontWeight: 700 }}>{fmtLoad(rec.weight, ex)}</span>
                      <ActionBadge action={rec.action} />
                    </div>
                  </div>
                  <p className="reason" style={{ marginTop: 2 }}>{rec.reason}</p>
                </div>
              );
            })}
          </div>
        </>
      ) : null}

      {next ? <p className="center muted mt-lg">Up next: <b style={{ color: 'var(--text)' }}>{next.name}</b></p> : null}

      <div className="sticky-bottom"><div><button className="btn primary big" onClick={onDone}>Done</button></div></div>
    </div>
  );
}
