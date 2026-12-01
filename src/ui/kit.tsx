import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fmtNum } from '../engine/progression';
import type { RecAction } from '../engine/types';

// ---------- icons (inline, no icon font) ----------
const I = (d: ReactNode, size = 22) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
);
export const Icon = {
  today: () => I(<><path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11" /></>),
  progress: () => I(<><path d="M3 20h18" /><path d="M5 16l4-5 4 3 6-8" /></>),
  history: () => I(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  settings: () => I(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>),
  check: (s = 22) => I(<path d="M5 12.5l4.5 4.5L19 7.5" />, s),
  chevron: () => I(<path d="M9 6l6 6-6 6" />, 18),
  back: () => I(<path d="M15 6l-6 6 6 6" />),
  close: () => I(<path d="M6 6l12 12M18 6L6 18" />),
  clock: () => I(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>, 16),
  bolt: () => I(<path d="M13 3L5 14h6l-1 7 8-11h-6l1-7z" />, 16),
  trophy: () => I(<><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" /></>, 18),
  plus: () => I(<path d="M12 5v14M5 12h14" />, 18),
  trash: () => I(<><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>, 18),
};

export const ActionBadge = ({ action, delta }: { action: RecAction; delta?: number }) => {
  if (action === 'increase') return <span className="badge up">▲ {delta ? `+${fmtNum(delta)}` : 'Up'}</span>;
  if (action === 'reduce') return <span className="badge down">▼ Reset</span>;
  if (action === 'reentry') return <span className="badge down">Ease in</span>;
  if (action === 'deload') return <span className="badge down">Lighter</span>;
  if (action === 'start') return <span className="badge accent">Start</span>;
  if (action === 'manual') return <span className="badge accent">Set</span>;
  return <span className="badge hold">Hold</span>;
};

export function Stepper({ label, value, step, onChange, min = 0, suffix }: {
  label: string; value: number; step: number; onChange: (v: number) => void; min?: number; suffix?: string;
}) {
  const [text, setText] = useState(fmtNum(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmtNum(value));
  }, [value]);
  const set = (v: number) => onChange(Math.max(min, Math.round(v * 1000) / 1000));
  return (
    <div>
      <div className="stepper-label">{label}{suffix ? <span className="faint"> · {suffix}</span> : null}</div>
      <div className="stepper">
        <button aria-label={`decrease ${label}`} onClick={() => set(value - step)}>−</button>
        <input
          inputMode="decimal"
          value={text}
          aria-label={label}
          onFocus={(e) => { focused.current = true; e.target.select(); }}
          onBlur={() => { focused.current = false; setText(fmtNum(value)); }}
          onChange={(e) => {
            setText(e.target.value);
            const n = parseFloat(e.target.value.replace(',', '.'));
            if (!Number.isNaN(n)) set(n);
          }}
        />
        <button aria-label={`increase ${label}`} onClick={() => set(value + step)}>+</button>
      </div>
    </div>
  );
}

export function NumInput({ value, onChange, placeholder, step, ariaLabel }: {
  value: number | undefined; onChange: (v: number | undefined) => void; placeholder?: string; step?: number; ariaLabel?: string;
}) {
  const [text, setText] = useState(value == null ? '' : fmtNum(value));
  useEffect(() => {
    const n = parseFloat(text.replace(',', '.'));
    if ((value == null && text !== '') || (value != null && n !== value)) setText(value == null ? '' : fmtNum(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      inputMode="decimal"
      step={step}
      placeholder={placeholder}
      aria-label={ariaLabel}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = parseFloat(e.target.value.replace(',', '.'));
        onChange(Number.isNaN(n) ? undefined : n);
      }}
    />
  );
}

export const Switch = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) => (
  <button role="switch" aria-checked={on} aria-label={label} className={`switch${on ? ' on' : ''}`} onClick={() => onChange(!on)} />
);

export function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        {children}
      </div>
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

// ---------- chart ----------

export interface ChartPoint { date: string; value: number }

export function LineChart({ points, target, height = 150, format = (v: number) => fmtNum(Math.round(v * 10) / 10), secondary }: {
  points: ChartPoint[]; target?: number; height?: number; format?: (v: number) => string; secondary?: ChartPoint[];
}) {
  const W = 340;
  const H = height;
  const pad = { l: 34, r: 10, t: 12, b: 20 };
  if (points.length === 0) return <div className="empty">No data yet. Log a few workouts.</div>;
  const all = [...points, ...(secondary ?? [])];
  const t0 = Math.min(...all.map((p) => +new Date(p.date)));
  const t1 = Math.max(...all.map((p) => +new Date(p.date)));
  const vals = all.map((p) => p.value).concat(target != null ? [target] : []);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  const span = hi - lo || Math.max(1, hi * 0.1);
  lo -= span * 0.12;
  hi += span * 0.12;
  const x = (d: string) => pad.l + (t1 === t0 ? (W - pad.l - pad.r) / 2 : ((+new Date(d) - t0) / (t1 - t0)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const path = (ps: ChartPoint[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const short = (d: string) => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const last = points[points.length - 1];
  const ticks = [lo + (hi - lo) * 0.15, lo + (hi - lo) * 0.5, lo + (hi - lo) * 0.85];
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="progress chart">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth="1" />
          <text x={pad.l - 6} y={y(t) + 3} textAnchor="end">{format(t)}</text>
        </g>
      ))}
      {target != null && (
        <g>
          <line x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} stroke="var(--accent)" strokeDasharray="4 4" strokeWidth="1.2" opacity="0.7" />
          <text x={W - pad.r} y={y(target) - 4} textAnchor="end" style={{ fill: 'var(--accent)' }}>goal {format(target)}</text>
        </g>
      )}
      {secondary && secondary.length > 1 && <path d={path(secondary)} fill="none" stroke="var(--faint)" strokeWidth="1.5" strokeDasharray="3 3" />}
      {points.length > 1 && <path d={path(points)} fill="none" stroke="var(--text)" strokeWidth="2" strokeLinejoin="round" />}
      {points.map((p) => <circle key={p.date} cx={x(p.date)} cy={y(p.value)} r={points.length > 30 ? 1.8 : 3} fill="var(--text)" />)}
      <circle cx={x(last.date)} cy={y(last.value)} r="4.5" fill="var(--accent)" />
      <text x={pad.l} y={H - 4}>{short(points[0].date)}</text>
      <text x={W - pad.r} y={H - 4} textAnchor="end">{short(last.date)}</text>
    </svg>
  );
}

// ---------- toast ----------
let toastFn: ((m: string) => void) | null = null;
export const toast = (m: string) => toastFn?.(m);
export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let t: number | undefined;
    toastFn = (m) => {
      setMsg(m);
      clearTimeout(t);
      t = window.setTimeout(() => setMsg(null), 2200);
    };
    return () => { toastFn = null; };
  }, []);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}

// ---------- formatting ----------
export const fmtDate = (iso: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }) =>
  new Date(iso).toLocaleDateString(undefined, opts);

export const fmtClock = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const relDays = (iso: string, now = new Date()) => {
  const d = Math.floor((new Date(now.toDateString()).getTime() - new Date(new Date(iso).toDateString()).getTime()) / 86_400_000);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 7) return `${d} days ago`;
  return fmtDate(iso, { month: 'short', day: 'numeric' });
};

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
