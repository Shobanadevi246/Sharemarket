const list = document.getElementById('list');
const title = document.getElementById('title');
const player = document.getElementById('player');
const prev = document.getElementById('prev');
const next = document.getElementById('next');
let videos = [];
let index = 0;

function play(i) {
  index = i;
  const v = videos[i];
  const frame = document.createElement('iframe');
  frame.src = `https://drive.google.com/file/d/${encodeURIComponent(v.driveId)}/preview`;
  frame.allow = 'autoplay; fullscreen';
  frame.allowFullscreen = true;
  frame.title = v.title;
  player.replaceChildren(frame);
  title.textContent = `${v.position}. ${v.title}`;
  list.querySelectorAll('button').forEach((b, n) => b.setAttribute('aria-current', n === i));
  prev.disabled = i === 0;
  next.disabled = i === videos.length - 1;
}

async function load() {
  const [me, res] = await Promise.all([fetch('/api/me'), fetch('/api/videos')]);
  if (!res.ok) return location.replace('/login.html');
  document.getElementById('who').textContent = (await me.json()).name;
  videos = await res.json();
  if (!videos.length) {
    title.textContent = 'No videos added yet';
    prev.hidden = next.hidden = true;
    return;
  }
  list.replaceChildren(...videos.map((v, i) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    const number = document.createElement('b');
    number.textContent = v.position;
    button.append(number, v.title);
    button.addEventListener('click', () => play(i));
    li.append(button);
    return li;
  }));
  play(0);
}

prev.addEventListener('click', () => play(index - 1));
next.addEventListener('click', () => play(index + 1));
document.getElementById('logout').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST' });
  location.replace('/');
});
load().catch(() => { title.textContent = 'Could not load videos. Refresh the page.'; });
