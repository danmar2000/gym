// Strength Coach server: serves the built app and stores the single user's
// state as a JSON file. Zero dependencies.
//
//   APP_PASSWORD=...  (required) password for the single user
//   DATA_DIR=./data   where state.json and rolling backups are written
//   PORT=8080
//   SESSION_SECRET=.. (optional) signs session cookies; generated & stored in DATA_DIR if unset

import { createServer } from 'node:http';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile, writeFile, rename, mkdir, readdir, unlink, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const DATA_DIR = process.env.DATA_DIR ?? join(ROOT, 'data');
const PORT = Number(process.env.PORT ?? 8080);
const PASSWORD = process.env.APP_PASSWORD;
const COOKIE = 'sc_session';
const SESSION_DAYS = 365;
const MAX_BODY = 20 * 1024 * 1024;

if (!PASSWORD || PASSWORD.length < 8) {
  console.error('APP_PASSWORD must be set (at least 8 characters).');
  process.exit(1);
}

await mkdir(join(DATA_DIR, 'backups'), { recursive: true });

async function loadSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const f = join(DATA_DIR, '.session-secret');
  if (existsSync(f)) return (await readFile(f, 'utf8')).trim();
  const s = randomBytes(32).toString('hex');
  await writeFile(f, s, { mode: 0o600 });
  return s;
}
const SECRET = await loadSecret();

const sign = (v) => createHmac('sha256', SECRET).update(v).digest('base64url');
const makeToken = () => {
  const exp = Date.now() + SESSION_DAYS * 86_400_000;
  // Tie the token to the password so changing APP_PASSWORD signs everyone out.
  const body = `${exp}.${sign(PASSWORD).slice(0, 12)}`;
  return `${body}.${sign(body)}`;
};
function validToken(t) {
  if (!t) return false;
  const i = t.lastIndexOf('.');
  if (i < 0) return false;
  const body = t.slice(0, i);
  const a = Buffer.from(t.slice(i + 1));
  const b = Buffer.from(sign(body));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  const [exp, pw] = body.split('.');
  return Number(exp) > Date.now() && pw === sign(PASSWORD).slice(0, 12);
}
const cookies = (req) => Object.fromEntries((req.headers.cookie ?? '').split(';').map((c) => c.trim().split('=')).filter((p) => p.length === 2));
const safeEq = (a, b) => {
  const x = createHmac('sha256', 'cmp').update(a).digest();
  const y = createHmac('sha256', 'cmp').update(b).digest();
  return timingSafeEqual(x, y);
};

// Simple login throttling per IP.
const attempts = new Map();
function throttled(ip) {
  const a = attempts.get(ip) ?? { n: 0, until: 0 };
  return a.until > Date.now();
}
function recordFail(ip) {
  const a = attempts.get(ip) ?? { n: 0, until: 0 };
  a.n++;
  if (a.n >= 5) a.until = Date.now() + Math.min(15 * 60_000, 2 ** (a.n - 5) * 30_000);
  attempts.set(ip, a);
}

const STATE = join(DATA_DIR, 'state.json');
async function readState() {
  try { return JSON.parse(await readFile(STATE, 'utf8')); } catch { return null; }
}
let writing = Promise.resolve();
function writeState(obj) {
  writing = writing.catch(() => {}).then(async () => {
    await mkdir(join(DATA_DIR, 'backups'), { recursive: true });
    const tmp = `${STATE}.tmp`;
    await writeFile(tmp, JSON.stringify(obj));
    await rename(tmp, STATE); // atomic replace
    // One backup per day, keep 30.
    const day = new Date().toISOString().slice(0, 10);
    const bf = join(DATA_DIR, 'backups', `state-${day}.json`);
    await writeFile(bf, JSON.stringify(obj));
    const files = (await readdir(join(DATA_DIR, 'backups'))).filter((f) => f.startsWith('state-')).sort();
    for (const f of files.slice(0, Math.max(0, files.length - 30))) await unlink(join(DATA_DIR, 'backups', f));
  });
  return writing;
}

const readBody = (req) => new Promise((resolve, reject) => {
  let size = 0;
  const chunks = [];
  req.on('data', (c) => {
    size += c.length;
    if (size > MAX_BODY) { reject(new Error('too large')); req.destroy(); }
    else chunks.push(c);
  });
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  req.on('error', reject);
});

const json = (res, code, obj, headers = {}) => {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(obj));
};

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};

const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
};

async function serveStatic(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = normalize(join(DIST, p));
  if (!file.startsWith(DIST)) return json(res, 400, { error: 'bad path' });
  let target = file;
  try {
    if (!(await stat(target)).isFile()) throw new Error();
  } catch {
    target = join(DIST, 'index.html'); // SPA fallback
  }
  try {
    const data = await readFile(target);
    const hashed = target.includes(`${join(DIST, 'assets')}`);
    res.writeHead(200, {
      'content-type': MIME[extname(target)] ?? 'application/octet-stream',
      'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...SECURITY_HEADERS,
    });
    res.end(data);
  } catch {
    json(res, 404, { error: 'not found' });
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const ip = (req.headers['x-forwarded-for']?.split(',')[0] ?? req.socket.remoteAddress ?? '').trim();
  const secure = req.headers['x-forwarded-proto'] === 'https' || process.env.COOKIE_SECURE === '1';
  try {
    if (url.pathname === '/api/health') return json(res, 200, { ok: true, strengthCoach: 1 });

    if (url.pathname === '/api/login' && req.method === 'POST') {
      if (throttled(ip)) return json(res, 429, { error: 'too many attempts' });
      const { password } = JSON.parse((await readBody(req)) || '{}');
      if (typeof password !== 'string' || !safeEq(password, PASSWORD)) {
        recordFail(ip);
        return json(res, 401, { error: 'invalid' });
      }
      attempts.delete(ip);
      const cookie = `${COOKIE}=${makeToken()}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`;
      return json(res, 200, { ok: true }, { 'set-cookie': cookie });
    }

    if (url.pathname === '/api/logout' && req.method === 'POST') {
      return json(res, 200, { ok: true }, { 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0` });
    }

    if (url.pathname.startsWith('/api/')) {
      if (!validToken(cookies(req)[COOKIE])) return json(res, 401, { error: 'auth required' });
      if (url.pathname === '/api/state' && req.method === 'GET') {
        const s = await readState();
        return json(res, 200, { state: s?.state ?? null });
      }
      if (url.pathname === '/api/state' && req.method === 'PUT') {
        const body = JSON.parse(await readBody(req));
        const st = body?.state;
        if (!st || !Array.isArray(st.workouts) || !Array.isArray(st.templates) || typeof st.updatedAt !== 'string') {
          return json(res, 400, { error: 'invalid state' });
        }
        const cur = await readState();
        // Refuse to overwrite newer data from another device; the client pulls instead.
        if (cur?.state?.updatedAt && cur.state.updatedAt > st.updatedAt) return json(res, 409, { error: 'stale' });
        await writeState({ savedAt: new Date().toISOString(), state: st });
        return json(res, 200, { ok: true });
      }
      return json(res, 404, { error: 'not found' });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method' });
    return serveStatic(req, res);
  } catch (e) {
    console.error(e);
    return json(res, 500, { error: 'server error' });
  }
});

server.listen(PORT, () => console.log(`Strength Coach on http://localhost:${PORT} (data: ${DATA_DIR})`));
