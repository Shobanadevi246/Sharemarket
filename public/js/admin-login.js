const form = document.getElementById('form');
const msg = document.getElementById('msg');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  msg.textContent = '';
  try {
    const res = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    if (res.ok) location.href = '/admin.html';
    else msg.textContent = (await res.json()).error;
  } catch {
    msg.textContent = 'Could not reach the server. Try again.';
  }
});
