const $ = (id) => document.getElementById(id);
let data = { users: [], logins: [], videos: [] };
let editing = false; // stop auto refresh from overwriting unsaved video edits

async function api(url, method = 'GET', body) {
  const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  if (res.status === 401) { location.replace('/admin-login.html'); throw new Error('Logged out'); }
  const out = await res.json();
  if (!res.ok) throw new Error(out.error);
  return out;
}

function say(text, ok = true) {
  $('msg').textContent = text;
  $('msg').classList.toggle('ok', ok);
}

const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');

// textContent only: user typed values are never treated as HTML
function cell(text, className) {
  const td = document.createElement('td');
  td.textContent = text;
  if (className) td.className = className;
  return td;
}

function button(label, className, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `btn small ${className}`;
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

function emptyRow(columns, text) {
  const tr = document.createElement('tr');
  const td = cell(text);
  td.colSpan = columns;
  tr.append(td);
  return tr;
}

async function act(fn, done) {
  try { await fn(); await refresh(); say(done); } catch (err) { say(err.message, false); }
}

function renderUsers() {
  const q = $('search').value.trim().toLowerCase();
  const rows = data.users.filter((u) => `${u.name} ${u.mobile} ${u.email}`.toLowerCase().includes(q)).map((u) => {
    const tr = document.createElement('tr');
    const actions = document.createElement('td');
    const set = (status, done) => act(() => api(`/api/admin/users/${u.id}/status`, 'POST', { status }), done);
    if (u.status !== 'approved') actions.append(button('Accept', '', () => set('approved', `${u.name} accepted.`)));
    if (u.status === 'pending') actions.append(button('Reject', 'danger', () => set('rejected', `${u.name} rejected.`)));
    if (u.status === 'approved') actions.append(button('Block', 'danger', () => set('rejected', `${u.name} blocked.`)));
    actions.append(button('Delete', 'ghost', () => {
      if (confirm(`Delete ${u.name} and their login history?`)) act(() => api(`/api/admin/users/${u.id}`, 'DELETE'), `${u.name} deleted.`);
    }));
    tr.append(cell(u.name, 'wrapcell'), cell(`${u.mobile}\n${u.email}`, 'contact'), cell(u.status, `status ${u.status}`),
      cell(when(u.created_at)), cell(when(u.last_login)), cell(u.login_count), actions);
    return tr;
  });
  $('users').replaceChildren(...(rows.length ? rows : [emptyRow(7, q ? 'No user matches your search.' : 'No one has logged in yet.')]));
}

function renderLogins() {
  const rows = data.logins.map((l) => {
    const tr = document.createElement('tr');
    tr.append(cell(when(l.at)), cell(l.name), cell(l.mobile), cell(l.email), cell(l.status, `status ${l.status}`));
    return tr;
  });
  $('logins').replaceChildren(...(rows.length ? rows : [emptyRow(5, 'No logins yet.')]));
}

function videoRow(v = { title: '', driveId: '' }) {
  const row = document.createElement('div');
  row.className = 'vrow';
  const number = document.createElement('b');
  const name = document.createElement('input');
  name.placeholder = 'Video title';
  name.value = v.title;
  const link = document.createElement('input');
  link.placeholder = 'Google Drive video link';
  link.value = v.driveId ? `https://drive.google.com/file/d/${v.driveId}/view` : '';
  row.append(number, name, link, button('Remove', 'danger', () => { row.remove(); editing = true; renumber(); }));
  row.addEventListener('input', () => { editing = true; });
  return row;
}

function renumber() {
  [...$('rows').children].forEach((row, i) => { row.firstChild.textContent = i + 1; });
}

function renderVideos() {
  const list = data.videos.length ? data.videos : Array.from({ length: 10 }, (_, i) => ({ title: `Video ${i + 1}`, driveId: '' }));
  $('rows').replaceChildren(...list.map(videoRow));
  renumber();
}

async function refresh() {
  data = await api('/api/admin/data');
  const count = (s) => data.users.filter((u) => u.status === s).length;
  $('s-pending').textContent = count('pending');
  $('s-approved').textContent = count('approved');
  $('s-rejected').textContent = count('rejected');
  $('s-videos').textContent = data.videos.length;
  renderUsers();
  renderLogins();
  if (!editing) renderVideos();
}

document.querySelectorAll('[data-tab]').forEach((tab) => tab.addEventListener('click', () => {
  document.querySelectorAll('[data-tab]').forEach((t) => {
    t.classList.toggle('ghost', t !== tab);
    $(`tab-${t.dataset.tab}`).hidden = t !== tab;
  });
  say('');
}));

$('search').addEventListener('input', renderUsers);
$('add').addEventListener('click', () => { $('rows').append(videoRow()); editing = true; renumber(); });
$('sync').addEventListener('click', () => act(async () => {
  say('Reading the Drive folder...');
  await api('/api/admin/videos/sync', 'POST');
  editing = false;
}, 'Videos loaded from Drive. Check the order below.'));
$('save').addEventListener('click', () => act(async () => {
  const videos = [...$('rows').children]
    .map((row) => { const [title, link] = row.querySelectorAll('input'); return { title: title.value, link: link.value.trim() }; })
    .filter((v) => v.link);
  if (!videos.length) throw new Error('Paste at least one video link.');
  await api('/api/admin/videos', 'PUT', { videos });
  editing = false;
}, 'Videos saved.'));

$('csv').addEventListener('click', () => {
  // A leading quote stops spreadsheet apps from running a value as a formula
  const safe = (v) => `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
  const rows = [['Name', 'Mobile', 'Email', 'Status', 'First login', 'Last login', 'Logins'],
    ...data.users.map((u) => [u.name, u.mobile, u.email, u.status, when(u.created_at), when(u.last_login), u.login_count])];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + rows.map((r) => r.map(safe).join(',')).join('\r\n')], { type: 'text/csv' }));
  a.download = 'users.csv';
  a.click();
  URL.revokeObjectURL(a.href);
});

$('logout').addEventListener('click', async () => {
  await api('/api/admin/logout', 'POST');
  location.replace('/');
});

refresh().catch((err) => say(err.message, false));
setInterval(() => refresh().catch(() => {}), 15000);
