const fs = require('fs/promises');
const path = require('path');

// PostgreSQL is used for hosted deployments. A small JSON store keeps local
// development usable on machines without a PostgreSQL installation.
let pool;
if (process.env.DATABASE_URL) {
  const { Pool } = require('pg');
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  });
  pool.on('error', (err) => console.error('Database error:', err.message));
} else {
  const dataFile = path.join(__dirname, 'data.json');
  let state = { users: [], logins: [], videos: [], nextUserId: 1, nextLoginId: 1 };
  let writes = Promise.resolve();
  const save = () => {
    writes = writes.then(() => fs.writeFile(dataFile, JSON.stringify(state, null, 2)));
    return writes;
  };
  const copy = (rows) => structuredClone(rows);
  pool = {
    async replaceVideos(list) {
      await pool.ready;
      state.videos = list.map((v, i) => ({ position: i + 1, title: v.title, drive_id: v.driveId }));
      await save();
    },
    async query(sql, params = []) {
      const q = sql.replace(/\s+/g, ' ').trim().toLowerCase();
      let rows = [];
      if (q.startsWith('select count(*)::int as n from videos')) rows = [{ n: state.videos.length }];
      else if (q.startsWith('insert into users')) {
        const [name, mobile, email] = params;
        if (!state.users.some((u) => u.mobile === mobile || u.email === email)) {
          state.users.push({ id: state.nextUserId++, name, mobile, email, status: 'pending', created_at: new Date().toISOString(), last_login: null, login_count: 0 });
          await save();
        }
      } else if (q.startsWith('select * from users where mobile')) {
        rows = copy(state.users.filter((u) => u.mobile === params[0] && u.email === params[1]));
      } else if (q.startsWith('update users set last_login')) {
        const u = state.users.find((x) => x.id === params[0]);
        if (u) { u.last_login = new Date().toISOString(); u.login_count += 1; await save(); }
      } else if (q.startsWith('insert into logins')) {
        state.logins.push({ id: state.nextLoginId++, user_id: params[0], at: new Date().toISOString() }); await save();
      } else if (q.startsWith('select id, name, status from users')) {
        const u = state.users.find((x) => x.id === params[0]);
        rows = u ? [{ id: u.id, name: u.name, status: u.status }] : [];
      } else if (q.startsWith('select position, title, drive_id as "driveid" from videos')) {
        rows = copy(state.videos).sort((a, b) => a.position - b.position).map((v) => ({ position: v.position, title: v.title, driveId: v.drive_id }));
      } else if (q.startsWith('select * from users order by')) {
        rows = copy(state.users).sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || b.created_at.localeCompare(a.created_at));
      } else if (q.startsWith('select l.at, u.name')) {
        rows = state.logins.map((l) => ({ ...l, ...state.users.find((u) => u.id === l.user_id) })).filter((l) => l.name).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100).map(({ at, name, mobile, email, status }) => ({ at, name, mobile, email, status }));
      } else if (q.startsWith('update users set status')) {
        const u = state.users.find((x) => x.id === params[1]); if (u) { u.status = params[0]; await save(); }
      } else if (q.startsWith('delete from users')) {
        state.users = state.users.filter((u) => u.id !== params[0]); state.logins = state.logins.filter((l) => l.user_id !== params[0]); await save();
      } else {
        throw new Error(`Unsupported local database query: ${q}`);
      }
      return { rows };
    },
  };
  pool.ready = fs.readFile(dataFile, 'utf8').then((raw) => { state = JSON.parse(raw); }).catch((err) => { if (err.code !== 'ENOENT') throw err; });
}

async function init() {
  if (!process.env.DATABASE_URL) return pool.ready;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id          SERIAL PRIMARY KEY,
      name        TEXT NOT NULL,
      mobile      TEXT NOT NULL UNIQUE,
      email       TEXT NOT NULL UNIQUE,
      status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_login  TIMESTAMPTZ,
      login_count INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS logins (
      id        SERIAL PRIMARY KEY,
      user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      at        TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS videos (
      position  INTEGER PRIMARY KEY CHECK (position > 0),
      title     TEXT NOT NULL,
      drive_id  TEXT NOT NULL
    );
  `);
}

// Replace the whole video list in one transaction
async function replaceVideos(list) {
  if (!process.env.DATABASE_URL) {
    return pool.replaceVideos(list);
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM videos');
    for (const [i, v] of list.entries()) {
      await client.query('INSERT INTO videos (position, title, drive_id) VALUES ($1,$2,$3)', [i + 1, v.title, v.driveId]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, init, replaceVideos };
