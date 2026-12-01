# Strength Coach

A personal, mobile-first adaptive strength training app. You open it and it shows exactly what to lift today. You log each set in one tap, and the next session's weights are recalculated from what you actually did.

## Run locally

```bash
npm install
npm test                      # progression engine test suite
npm run dev                   # http://localhost:5173 (local-only mode)
npm run build && APP_PASSWORD='choose-a-long-password' npm start   # http://localhost:8080 (server mode)
```

## Architecture

```
src/engine/      Pure, deterministic logic. No UI, no storage, no AI.
  progression.ts   Double-progression recommendations with explanations
  strength.ts      e1RM, verified rep PRs, goal progress, target-date estimates
  plan.ts          Rotation, workout modes, fatigue signal, duration estimate
  *.test.ts        Vitest suites
src/data/        App state, derivations from history, IndexedDB store and sync
src/ui/          React screens: Onboarding, Today, Workout, Summary, Progress, History, Settings
server/server.mjs  Zero-dependency Node server: static files + password-protected JSON state
```

**Everything is derived from history.** No hidden progression state is stored. Each recommendation is a pure function of the logged sessions for that *track* (one exercise in one workout, e.g. *Push A / Bench Press*), plus the starting weight from setup and any manual override. Editing or deleting a past workout changes future recommendations immediately.

### Progression rules

1. A manual working weight (Settings → Working weights) applies until a newer session is logged.
2. With no history, the starting weight and expected reps from setup are used.
3. Only the latest non-deload session with logged sets is evaluated. Missing or skipped sets are never failures.
   - All prescribed sets at or above the top of the rep range, with sufficient RIR (when recorded), for *N* consecutive sessions → add the exercise's smallest increment. *N* = 1 for compound and 2 for isolation by default.
   - Any performed set below the rep minimum = a miss. One miss → hold. Two consecutive misses at that weight or heavier → reduce about 10%, rounded down to the plate grid.
   - Otherwise → hold the weight and aim for +1 rep per set.
4. Pain or a technique flag blocks increases. Pain in two sessions in a row → reduce.
5. Breaks from the *lift* (any track, so Push B bench counts for Push A) of 14, 28 or 56+ days → −5%, −10% or −20%.
6. Fatigue: 3+ missed exercises (or repeated pain or 0-RIR sets) in the last 14 days → the app suggests a *lighter session*. Lighter sessions are ~10% lighter and are ignored when evaluating progression.

Heavy and volume days progress independently, while sharing one strength history (`lift` key) for e1RM charts, PRs and goals. Weighted pull-ups log **added** weight, and body weight is stored with each workout. Goal estimates for bodyweight lifts use body weight + added weight.

**Estimated vs verified:** e1RM uses Epley on sets of ≤12 reps (recorded RIR is added, capped at 3). A goal counts as achieved only when a logged set actually meets it.

## Data & persistence

- **On device:** IndexedDB (with `navigator.storage.persist()`). Every set is written the moment it is logged. Data survives reloads and redeploys on the same origin.
- **Server mode:** when served by `server/server.mjs`, the app detects `/api/health`, asks for the password, and syncs the full state to `DATA_DIR/state.json`. Writes are atomic, with one rolling backup per day (30 kept). Last write wins, and the server refuses to overwrite newer data with an older copy.
- **Backup:** Settings → Export JSON / Import JSON.

## Deploying

### Option A: Server with persistent disk (recommended; syncs across devices)

Any host that runs a Docker container with a persistent volume works (Fly.io, Railway, Render, a VPS):

```bash
docker build -t strength-coach .
docker run -d -p 8080:8080 -v strength-data:/data \
  -e APP_PASSWORD='a-long-password' -e COOKIE_SECURE=1 strength-coach
```

Fly.io example:

```bash
fly launch --no-deploy                 # accept the Dockerfile
fly volumes create data --size 1
# in fly.toml add:  [mounts] source="data" destination="/data"
fly secrets set APP_PASSWORD='a-long-password' COOKIE_SECURE=1
fly deploy
```

Serve over HTTPS. The session cookie is `HttpOnly; SameSite=Strict`, and `Secure` when behind HTTPS (`x-forwarded-proto`) or with `COOKIE_SECURE=1`. Login attempts are throttled.

### Option B: Static hosting (GitHub Pages, Netlify, …)

```bash
BASE=/your-subpath/ npm run build   # BASE=/ for a domain root
```

Upload `dist/`. With no server, data lives only in that browser (nothing personal leaves the device, so no login is needed). Export backups regularly.

## Tests

- `npm test`: unit tests for the engine: progression, stalls, single vs repeated misses, missed and partial workouts, skipped exercises, increments and plate rounding, heavy vs volume tracks, compound vs isolation rates, RIR, pain and form, breaks, deloads, weighted pull-ups, manual overrides, edited history, e1RM, PRs, goals, date estimates, rotation and modes.
- `scripts/e2e.mjs`: browser test against a running server: login → onboarding → workout → finish → next recommendation → reload → history edit → cross-device pull.
