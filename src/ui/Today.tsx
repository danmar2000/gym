import { useMemo, useState } from 'react';
import { estimateMinutes, slotsForMode, type WorkoutMode } from '../engine/plan';
import { fmtLoad, fmtNum, sessionWeight } from '../engine/progression';
import { startWorkout } from '../data/actions';
import { activeWorkout, fatigue, nextTemplate, previousPerformance, recommendFor, workoutsInWeek } from '../data/derive';
import { trackId } from '../data/model';
import { useAppState } from '../data/store';
import { ActionBadge, fmtClock, Icon, relDays, Seg, Sheet, Switch } from './kit';

const MODES: { value: WorkoutMode; label: string }[] = [
  { value: 'full', label: 'Full' },
  { value: 'short', label: 'Short' },
  { value: 'minimum', label: 'Minimum' },
];

export function Today({ onOpenWorkout }: { onOpenWorkout: () => void }) {
  const st = useAppState();
  const active = activeWorkout(st);
  const [mode, setMode] = useState<WorkoutMode>('full');
  const [lighter, setLighter] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const now = useMemo(() => new Date(), [st]);
  const next = nextTemplate(st);
  const tpl = st.templates.find((t) => t.id === pickedId) ?? next;
  const fat = fatigue(st, now);
  const week = workoutsInWeek(st, now);

  if (!tpl) return <div className="empty">No workouts in your program. Add one in Settings.</div>;

  const planned = slotsForMode(tpl.slots, mode);
  const minutes = estimateMinutes(planned, st.exercises);

  return (
    <div style={{ paddingBottom: active ? 0 : 84 }}>
      <div className="row between">
        <div className="muted small">{now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        <span className="pill num">{week}/{st.settings.weeklyTarget} this week</span>
      </div>

      {active ? (
        <div className="card mt-lg stack">
          <div className="row between">
            <div>
              <div className="muted small">In progress</div>
              <h3>{active.templateName}</h3>
            </div>
            <span className="pill num">{active.exercises.reduce((a, e) => a + e.sets.length, 0)} sets</span>
          </div>
          <button className="btn primary big" onClick={onOpenWorkout}>Resume workout</button>
        </div>
      ) : null}

      <div className="row between" style={{ marginTop: 14 }}>
        <h1>{tpl.name}</h1>
        <button className="link small" onClick={() => setPicker(true)}>Change</button>
      </div>
      <div className="row muted small" style={{ gap: 14 }}>
        <span className="row" style={{ gap: 5 }}><Icon.clock /> ~{minutes} min</span>
        <span>{planned.length} exercises · {planned.reduce((a, s) => a + s.sets, 0)} sets</span>
        {pickedId && pickedId !== next?.id ? <span className="faint">out of order</span> : null}
      </div>

      <div className="mt-lg"><Seg value={mode} options={MODES} onChange={setMode} /></div>

      {fat.suggest && !lighter ? (
        <div className="banner mt">
          <b>A lighter session is recommended.</b> {fat.reason} Turn on “Lighter session” below. It still counts toward your streak.
        </div>
      ) : null}

      <div className="stack mt">
        {tpl.slots.map((slot, i) => {
          const ex = st.exercises[slot.exerciseId];
          if (!ex) return null;
          const included = i < planned.length;
          const rec = recommendFor(st, tpl, slot, now, lighter);
          const prev = previousPerformance(st, trackId(tpl.id, slot.exerciseId));
          const sameReps = rec.targetReps.every((r) => r === rec.targetReps[0]);
          const baseline = recommendFor(st, tpl, slot, now, false);
          return (
            <div key={slot.exerciseId + i} className={`card${included ? '' : ' dim'}`}>
              <div className="row" style={{ alignItems: 'flex-start' }}>
                <div className="ex-index">{i + 1}</div>
                <div className="grow">
                  <div className="row between">
                    <h3>{ex.name}</h3>
                    <ActionBadge action={rec.action} delta={rec.action === 'increase' && prev ? rec.weight - sessionWeight(prev.sets) : undefined} />
                  </div>
                  <div className="muted small num">
                    {slot.sets} × {slot.repMin}–{slot.repMax} · rest {fmtClock(slot.restSec)}
                  </div>
                </div>
              </div>
              {included ? (
                <>
                  <div className="row between mt" style={{ alignItems: 'baseline' }}>
                    <div className="weight-xl">{fmtLoad(rec.weight, ex)}</div>
                    <div className="muted num">
                      {sameReps ? `${slot.sets} × ${rec.targetReps[0]}` : rec.targetReps.join(' · ')} reps
                    </div>
                  </div>
                  <p className="reason mt" style={{ marginTop: 6 }}>{rec.reason}</p>
                  {rec.caution ? <p className="caution" style={{ marginTop: 6 }}>⚠ {rec.caution}</p> : null}
                  {lighter && baseline.weight !== rec.weight ? <p className="faint tiny" style={{ marginTop: 4 }}>Normal: {fmtLoad(baseline.weight, ex)}</p> : null}
                  {prev ? (
                    <p className="faint small num" style={{ marginTop: 8 }}>
                      Last ({relDays(prev.date, now)}): {summarizeSets(prev.sets)}
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="faint small" style={{ marginTop: 8 }}>Skipped in {mode} mode. Not counted as a failure.</p>
              )}
            </div>
          );
        })}
      </div>

      <div className="card tight mt toggle">
        <div>
          <div style={{ fontWeight: 600 }}>Lighter session</div>
          <div className="muted small">~10% lighter, ignored by progression</div>
        </div>
        <Switch on={lighter} onChange={setLighter} label="Lighter session" />
      </div>

      {!active ? (
        <div className="sticky-bottom">
          <div>
            <button
              className="btn primary big"
              onClick={() => {
                startWorkout(tpl, mode, lighter);
                setPickedId(null);
                onOpenWorkout();
              }}
            >
              Start {mode === 'full' ? '' : `${mode} `}workout
            </button>
          </div>
        </div>
      ) : null}

      {picker ? (
        <Sheet onClose={() => setPicker(false)}>
          <h3>Choose workout</h3>
          <p className="muted small" style={{ margin: '4px 0 10px' }}>The rotation continues from whichever workout you complete.</p>
          <div className="list">
            {st.templates.map((t) => (
              <button key={t.id} className="list-item" onClick={() => { setPickedId(t.id); setPicker(false); }}>
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>{t.name} {t.id === next?.id ? <span className="badge accent">Up next</span> : null}</div>
                  <div className="muted small">{t.slots.map((s) => st.exercises[s.exerciseId]?.name).join(' · ')}</div>
                </div>
                {t.id === tpl.id ? Icon.check(18) : null}
              </button>
            ))}
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}

/** "80 × 6, 6, 5" or "80 × 6, 77.5 × 5" */
export function summarizeSets(sets: { weight: number; reps: number }[]): string {
  const groups: { w: number; reps: number[] }[] = [];
  for (const s of sets) {
    const g = groups[groups.length - 1];
    if (g && g.w === s.weight) g.reps.push(s.reps);
    else groups.push({ w: s.weight, reps: [s.reps] });
  }
  return groups.map((g) => `${fmtNum(g.w)} × ${g.reps.join(', ')}`).join(' · ');
}
