const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { pool, init, replaceVideos } = require('./db');
const { listFolder, extractFileId } = require('./drive');

const PORT = process.env.PORT || 1098;
const PROD = process.env.NODE_ENV === 'production';
const CONFIG = {
  adminUser: process.env.ADMIN_USERNAME || 'Admin@sharemarket.com',
  adminPass: process.env.ADMIN_PASSWORD || 'Admin@Sharemarket_123',
  userUser: process.env.USER_USERNAME || 'user@login.com',
  userPass: process.env.USER_PASSWORD || 'user@123',
  folderId: process.env.DRIVE_FOLDER_ID || '1WBnkXZ60CJCZmCTUNrklbQ6PGw_rY3o0',
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
};

if (PROD) {
  const required = ['DATABASE_URL', 'ADMIN_USERNAME', 'ADMIN_PASSWORD', 'USER_USERNAME', 'USER_PASSWORD'];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) throw new Error(`Missing required production environment variables: ${missing.join(', ')}`);
}

/* ---------- signed cookie sessions ---------- */
const sign = (data) => crypto.createHmac('sha256', CONFIG.secret).update(data).digest('base64url');
const safeEqual = (a, b) => crypto.timingSafeEqual(
  crypto.createHash('sha256').update(String(a)).digest(),
  crypto.createHash('sha256').update(String(b)).digest(),
);

function setSession(res, name, payload, hours) {
  const body = Buffer.from(JSON.stringify({ ...payload, kind: name, exp: Date.now() + hours * 36e5 })).toString('base64url');
  res.cookie(name, `${body}.${sign(body)}`, { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: hours * 36e5 });
}

function readSession(req, name) {
  const found = (req.headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`));
  if (!found) return null;
  const [body, mac] = found.slice(name.length + 1).split('.');
  if (!body || !mac || !safeEqual(mac, sign(body))) return null;
  const data = JSON.parse(Buffer.from(body, 'base64url').toString());
  return data.kind === name && data.exp > Date.now() ? data : null;
}

async function currentUser(req) {
  const session = readSession(req, 'user');
  if (!session) return null;
  const { rows } = await pool.query('SELECT id, name, status FROM users WHERE id = $1', [session.id]);
  return rows[0] || null;
}

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

const requireAdmin = (req, res, next) =>
  readSession(req, 'admin') ? next() : res.status(401).json({ error: 'Admin login required.' });

/* ---------- limit wrong password attempts ---------- */
const attempts = new Map();
function loginLimit(req, res, next) {
  const now = Date.now();
  const key = `${req.path}|${req.ip}`;
  let entry = attempts.get(key);
  if (!entry || entry.reset < now) attempts.set(key, entry = { count: 0, reset: now + 15 * 60e3 });
  if (entry.count >= 10) return res.status(429).json({ error: 'Too many wrong attempts. Try again after 15 minutes.' });
  req.failedLogin = () => { entry.count += 1; };
  next();
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '20kb' }));

/* ---------- user ---------- */
app.post('/api/login', loginLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const username = String(b.username || '').trim().toLowerCase();
  const name = String(b.name || '').trim();
  const mobile = String(b.mobile || '').replace(/[\s-]/g, '').replace(/^(\+91|91(?=\d{10}$)|0(?=\d{10}$))/, '');
  const email = String(b.email || '').trim().toLowerCase();

  if (username !== CONFIG.userUser.toLowerCase() || !safeEqual(b.password || '', CONFIG.userPass)) {
    req.failedLogin();
    return res.status(401).json({ error: 'Wrong username or password.' });
  }
  if (name.length < 2 || name.length > 60) return res.status(400).json({ error: 'Enter your name.' });
  if (!/^[6-9]\d{9}$/.test(mobile)) return res.status(400).json({ error: 'Enter a valid 10 digit mobile number.' });
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email ID.' });
  }

  // First time: create a pending request
  await pool.query('INSERT INTO users (name, mobile, email) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [name, mobile, email]);
  const { rows } = await pool.query('SELECT * FROM users WHERE mobile = $1 AND email = $2', [mobile, email]);
  const user = rows[0];
  if (!user) {
    req.failedLogin();
    return res.status(409).json({ error: 'This mobile number or email is already registered with different details. Use the same ones as your first login, or contact the admin.' });
  }
  await pool.query('UPDATE users SET last_login = now(), login_count = login_count + 1 WHERE id = $1', [user.id]);
  await pool.query('INSERT INTO logins (user_id) VALUES ($1)', [user.id]);
  setSession(res, 'user', { id: user.id }, 24 * 7);
  res.json({ status: user.status });
}));

app.get('/api/me', wrap(async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'Not logged in.' });
  res.json({ name: user.name, status: user.status });
}));

app.get('/api/videos', wrap(async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: 'Please log in.' });
  if (user.status !== 'approved') return res.status(403).json({ error: 'Waiting for admin approval.' });
  const { rows } = await pool.query('SELECT position, title, drive_id AS "driveId" FROM videos ORDER BY position');
  res.set('Cache-Control', 'no-store').json(rows);
}));

app.post('/api/logout', (req, res) => {
  res.clearCookie('user').json({ ok: true });
});

/* ---------- admin ---------- */
app.post('/api/admin/login', loginLimit, (req, res) => {
  const b = req.body || {};
  const userOk = String(b.username || '').trim().toLowerCase() === CONFIG.adminUser.toLowerCase();
  if (!userOk || !safeEqual(b.password || '', CONFIG.adminPass)) {
    req.failedLogin();
    return res.status(401).json({ error: 'Wrong username or password.' });
  }
  setSession(res, 'admin', {}, 8);
  res.json({ ok: true });
});

app.post('/api/admin/logout', (req, res) => {
  res.clearCookie('admin').json({ ok: true });
});

app.get('/api/admin/data', requireAdmin, wrap(async (req, res) => {
  const [users, logins, videos] = await Promise.all([
    pool.query('SELECT * FROM users ORDER BY (status = \'pending\') DESC, created_at DESC'),
    pool.query('SELECT l.at, u.name, u.mobile, u.email, u.status FROM logins l JOIN users u ON u.id = l.user_id ORDER BY l.at DESC LIMIT 100'),
    pool.query('SELECT position, title, drive_id AS "driveId" FROM videos ORDER BY position'),
  ]);
  res.set('Cache-Control', 'no-store').json({ users: users.rows, logins: logins.rows, videos: videos.rows });
}));

app.post('/api/admin/users/:id/status', requireAdmin, wrap(async (req, res) => {
  const { status } = req.body || {};
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || !['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Invalid request.' });
  await pool.query('UPDATE users SET status = $1 WHERE id = $2', [status, id]);
  res.json({ ok: true });
}));

app.delete('/api/admin/users/:id', requireAdmin, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid request.' });
  await pool.query('DELETE FROM users WHERE id = $1', [id]);
  res.json({ ok: true });
}));

async function syncFromDrive() {
  const files = await listFolder(CONFIG.folderId);
  const videos = files.filter((f) => !/\.(jpe?g|png|gif|webp|pdf|docx?|xlsx?|txt|zip)$/i.test(f.name));
  // Never wipe the saved list if Drive returns nothing
  if (!videos.length) throw new Error('No videos found');
  await replaceVideos(videos.map((f) => ({ title: f.name.replace(/\.(mp4|mov|mkv|avi|webm)$/i, ''), driveId: f.driveId })));
  return videos.length;
}

app.post('/api/admin/videos/sync', requireAdmin, wrap(async (req, res) => {
  try {
    res.json({ count: await syncFromDrive() });
  } catch (err) {
    console.error('Drive sync failed:', err.message);
    res.status(502).json({ error: 'Could not read the Drive folder. Set sharing to "Anyone with the link", or paste the video links below.' });
  }
}));

app.put('/api/admin/videos', requireAdmin, wrap(async (req, res) => {
  const input = Array.isArray(req.body?.videos) ? req.body.videos.slice(0, 100) : null;
  if (!input) return res.status(400).json({ error: 'Invalid request.' });
  const list = [];
  for (const [i, v] of input.entries()) {
    const driveId = extractFileId(v?.link);
    if (!driveId) return res.status(400).json({ error: `Video ${i + 1}: paste a Google Drive file link (not a folder link).` });
    list.push({ title: String(v.title || '').trim().slice(0, 150) || `Video ${i + 1}`, driveId });
  }
  await replaceVideos(list);
  res.json({ count: list.length });
}));

/* ---------- pages ---------- */
// The videos page opens only for approved users
app.get(['/videos', '/videos.html'], wrap(async (req, res) => {
  const user = await currentUser(req);
  if (!user || user.status !== 'approved') return res.redirect('/login.html');
  res.sendFile(path.join(__dirname, 'public', 'videos.html'));
}));
app.get('/admin', (req, res) => res.redirect('/admin.html'));
app.use(express.static(path.join(__dirname, 'public')));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: 'Something went wrong. Please try again.' });
});

init()
  .then(async () => {
    app.listen(PORT, () => console.log(`Running on http://localhost:${PORT}`));
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM videos');
    if (!rows[0].n) {
      syncFromDrive()
        .then((n) => console.log(`Loaded ${n} videos from Drive`))
        .catch((err) => console.log(`Drive videos not loaded (${err.message}). Add them in the admin dashboard.`));
    }
  })
  .catch((err) => {
    console.error('Could not start:', err.message);
    process.exit(1);
  });
