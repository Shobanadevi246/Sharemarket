const form = document.getElementById('form');
const waiting = document.getElementById('waiting');
const msg = document.getElementById('msg');
let timer;

function show(status, name) {
  clearTimeout(timer);
  if (status === 'approved') return location.replace('/videos');
  form.hidden = true;
  waiting.hidden = false;
  const rejected = status === 'rejected';
  document.getElementById('wait-title').textContent = rejected ? 'Access not approved' : 'Waiting for approval';
  document.getElementById('wait-text').textContent = rejected
    ? 'The admin has not given you access. Contact the admin if this is a mistake.'
    : `${name ? name + ', your' : 'Your'} request has reached the admin. The videos open here automatically once you are approved. You can also come back later and log in with the same details.`;
  if (!rejected) timer = setTimeout(check, 8000);
}

async function check() {
  try {
    const res = await fetch('/api/me');
    if (res.ok) { const me = await res.json(); show(me.status, me.name); }
    else if (!waiting.hidden) { waiting.hidden = true; form.hidden = false; }
  } catch { timer = setTimeout(check, 8000); }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  msg.textContent = '';
  try {
    const data = Object.fromEntries(new FormData(form));
    const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const out = await res.json();
    if (res.ok) show(out.status, data.name.trim());
    else msg.textContent = out.error;
  } catch {
    msg.textContent = 'Could not reach the server. Check your internet and try again.';
  }
  button.disabled = false;
});

document.getElementById('back').addEventListener('click', async () => {
  clearTimeout(timer);
  await fetch('/api/logout', { method: 'POST' });
  location.reload();
});

check();
