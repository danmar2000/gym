// Local-first store: IndexedDB on the device, optionally synced to the bundled
// Node server (password-protected) when the app is served by it.

import { useSyncExternalStore } from 'react';
import { freshState } from './defaults';
import type { AppState } from './model';

const DB = 'strength-coach';
const KEY = 'state';

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const r = db.transaction('kv').objectStore('kv').get(key);
    r.onsuccess = () => resolve(r.result as T | undefined);
    r.onerror = () => reject(r.error);
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---------- state container ----------

let state: AppState = freshState();
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export type SyncStatus = 'local' | 'synced' | 'syncing' | 'offline' | 'login' | 'error';
let sync: { status: SyncStatus; server: boolean; lastSync?: string } = { status: 'local', server: false };
const syncListeners = new Set<() => void>();
const setSync = (s: Partial<typeof sync>) => {
  sync = { ...sync, ...s };
  syncListeners.forEach((l) => l());
};

export const getState = () => state;
export const isLoaded = () => loaded;

export function useStore<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => sel(state));
}
export const useAppState = () => useStore((s) => s);
export const useSync = () => useSyncExternalStore((l) => (syncListeners.add(l), () => syncListeners.delete(l)), () => sync);

/** Mutate a draft copy of the state; persisted immediately. */
export function update(fn: (draft: AppState) => void, opts: { silent?: boolean } = {}): void {
  const draft = structuredClone(state);
  fn(draft);
  if (!opts.silent) draft.updatedAt = new Date().toISOString();
  state = draft;
  emit();
  persist();
}

export function replaceState(next: AppState): void {
  state = migrate(next);
  emit();
  persist();
}

function migrate(s: AppState): AppState {
  const base = freshState();
  return {
    ...base,
    ...s,
    settings: { ...base.settings, ...s.settings, increments: { ...base.settings.increments, ...s.settings?.increments }, progression: { ...base.settings.progression, ...s.settings?.progression } },
    exercises: { ...s.exercises },
    tracks: s.tracks ?? {},
    workouts: s.workouts ?? [],
    goals: s.goals ?? [],
    bodyWeightLog: s.bodyWeightLog ?? [],
  };
}

let writeChain: Promise<void> = Promise.resolve();
function persist() {
  const snapshot = state;
  // Serialise writes so they land in order. IndexedDB write is fast; every set is saved immediately.
  writeChain = writeChain.then(() => idbSet(KEY, snapshot)).catch((e) => {
    console.error('save failed', e);
    try { localStorage.setItem('strength-coach-fallback', JSON.stringify(snapshot)); } catch { /* ignore */ }
  });
  schedulePush();
}

export async function load(): Promise<void> {
  try {
    const s = (await idbGet<AppState>(KEY)) ?? fallback();
    if (s) state = migrate(s);
  } catch {
    const s = fallback();
    if (s) state = migrate(s);
  }
  loaded = true;
  emit();
  navigator.storage?.persist?.().catch(() => {});
  void initSync();
}

function fallback(): AppState | undefined {
  try {
    const raw = localStorage.getItem('strength-coach-fallback');
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

// ---------- server sync (only when served by server/server.mjs) ----------

const api = (p: string) => new URL(`api/${p}`, document.baseURI).toString();
let pushTimer: number | undefined;

async function initSync() {
  try {
    const h = await fetch(api('health'), { cache: 'no-store' });
    const j = h.ok && h.headers.get('content-type')?.includes('json') ? await h.json() : null;
    if (!j?.strengthCoach) return setSync({ status: 'local', server: false });
  } catch {
    return setSync({ status: 'local', server: false });
  }
  setSync({ server: true });
  await pull();
  window.addEventListener('online', () => void pull());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void pull();
  });
}

export async function pull(): Promise<void> {
  if (!sync.server) return;
  setSync({ status: 'syncing' });
  try {
    const r = await fetch(api('state'), { credentials: 'same-origin', cache: 'no-store' });
    if (r.status === 401) return setSync({ status: 'login' });
    if (!r.ok) throw new Error(String(r.status));
    const remote = (await r.json()) as { state: AppState | null };
    const rs = remote.state;
    if (rs && rs.updatedAt > state.updatedAt) {
      // Keep the local active-workout UI pointer if it refers to the same workout.
      state = migrate({ ...rs, active: rs.active ?? state.active });
      emit();
      await idbSet(KEY, state);
      setSync({ status: 'synced', lastSync: new Date().toISOString() });
    } else if (!rs || rs.updatedAt < state.updatedAt) {
      await push();
    } else {
      setSync({ status: 'synced', lastSync: new Date().toISOString() });
    }
  } catch {
    setSync({ status: navigator.onLine ? 'error' : 'offline' });
  }
}

function schedulePush() {
  if (!sync.server || sync.status === 'login') return;
  clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => void push(), 1200);
}

async function push(): Promise<void> {
  setSync({ status: 'syncing' });
  try {
    const r = await fetch(api('state'), {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ state }),
    });
    if (r.status === 401) return setSync({ status: 'login' });
    if (r.status === 409) return void (await pull()); // server has newer data from another device
    if (!r.ok) throw new Error(String(r.status));
    setSync({ status: 'synced', lastSync: new Date().toISOString() });
  } catch {
    setSync({ status: navigator.onLine ? 'error' : 'offline' });
  }
}

export async function login(password: string): Promise<boolean> {
  const r = await fetch(api('login'), {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  if (!r.ok) return false;
  setSync({ status: 'syncing' });
  await pull();
  return true;
}

export async function logout(): Promise<void> {
  await fetch(api('logout'), { method: 'POST', credentials: 'same-origin' }).catch(() => {});
  setSync({ status: 'login' });
}

// ---------- backup ----------

export function exportJson(): string {
  return JSON.stringify({ app: 'strength-coach', exportedAt: new Date().toISOString(), state }, null, 2);
}

export function importJson(text: string): void {
  const parsed = JSON.parse(text);
  const s: AppState | undefined = parsed?.state ?? parsed;
  if (!s || !Array.isArray(s.workouts) || !Array.isArray(s.templates) || !s.settings) throw new Error('Not a Strength Coach backup');
  replaceState({ ...s, updatedAt: new Date().toISOString() });
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void writeChain);
}
