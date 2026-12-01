import { useEffect, useState } from 'react';
import { activeWorkout } from './data/derive';
import { login, useAppState, useSync } from './data/store';
import { History } from './ui/History';
import { Icon, ToastHost } from './ui/kit';
import { Onboarding } from './ui/Onboarding';
import { Progress } from './ui/Progress';
import { Settings } from './ui/Settings';
import { Summary } from './ui/Summary';
import { Today } from './ui/Today';
import { Workout } from './ui/Workout';

type Tab = 'today' | 'progress' | 'history' | 'settings';
type Overlay = null | { kind: 'workout' } | { kind: 'summary'; id: string };

export function App() {
  const st = useAppState();
  const sync = useSync();
  const [tab, setTab] = useState<Tab>('today');
  // Jump straight back into an unfinished workout on launch.
  const [overlay, setOverlay] = useState<Overlay>(() => (activeWorkout(st) ? { kind: 'workout' } : null));

  useEffect(() => window.scrollTo(0, 0), [tab, overlay]);

  if (sync.status === 'login') return <Login />;
  if (!st.setupDone) return <div className="app full"><Onboarding /><ToastHost /></div>;

  if (overlay?.kind === 'workout') {
    return (
      <div className="app full">
        <Workout
          onClose={() => setOverlay(null)}
          onFinished={(id) => { setTab('today'); setOverlay(id ? { kind: 'summary', id } : null); }}
        />
        <ToastHost />
      </div>
    );
  }
  if (overlay?.kind === 'summary') {
    return <div className="app full"><Summary workoutId={overlay.id} onDone={() => setOverlay(null)} /></div>;
  }

  const tabs: { id: Tab; label: string; icon: () => JSX.Element }[] = [
    { id: 'today', label: 'Today', icon: Icon.today },
    { id: 'progress', label: 'Progress', icon: Icon.progress },
    { id: 'history', label: 'History', icon: Icon.history },
    { id: 'settings', label: 'Settings', icon: Icon.settings },
  ];

  return (
    <>
      <div className="app">
        {tab === 'today' && <Today onOpenWorkout={() => setOverlay({ kind: 'workout' })} />}
        {tab === 'progress' && <Progress />}
        {tab === 'history' && <History />}
        {tab === 'settings' && <Settings />}
      </div>
      <div className="tabbar">
        <nav>
          {tabs.map((t) => (
            <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
              {t.icon()}
              {t.label}
            </button>
          ))}
        </nav>
      </div>
      <ToastHost />
    </>
  );
}

function Login() {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="app full" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: '80dvh' }}>
      <div className="logo" style={{ width: 52, height: 52, borderRadius: 16 }}>{Icon.today()}</div>
      <h1 className="mt">Strength Coach</h1>
      <p className="muted">Enter your password to sync your training data.</p>
      <form
        className="stack mt-lg"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr('');
          const ok = await login(pw).catch(() => false);
          setBusy(false);
          if (!ok) setErr('Wrong password, or the server is unreachable.');
        }}
      >
        <input type="password" autoComplete="current-password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
        {err ? <p className="small" style={{ color: 'var(--danger)' }}>{err}</p> : null}
        <button className="btn primary big" disabled={!pw || busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  );
}
