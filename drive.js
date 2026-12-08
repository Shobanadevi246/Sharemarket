// Google Drive helpers: read a public folder and turn share links into file IDs.

const decode = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/&amp;/g, '&');

// Lesson numbers are at the end of these Drive filenames (01, 2, 03 ...).
const naturalSort = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
const lessonNumber = (name) => {
  const withoutExtension = name.replace(/\.[^.]+$/, '');
  const match = withoutExtension.match(/(?:^|\D)(\d+)\D*$/);
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
};
const lessonSort = (a, b) => lessonNumber(a.name) - lessonNumber(b.name) || naturalSort(a, b);

function parseFolderHtml(html) {
  const files = [];
  for (const block of html.split(/class="flip-entry"/).slice(1)) {
    const id = block.match(/\/file\/d\/([\w-]{20,})/);
    const name = block.match(/class="flip-entry-title">([^<]*)</);
    if (id && name) files.push({ driveId: id[1], name: decode(name[1]).trim() });
  }
  return files.sort(lessonSort);
}

async function listFolder(folderId) {
  const res = await fetch(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}`, {
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Google Drive returned ${res.status}`);
  return parseFolderHtml(await res.text());
}

// Accepts a Drive share link or a bare file ID. Returns null for anything else.
function extractFileId(input) {
  const s = String(input || '').trim();
  if (/^[\w-]{20,}$/.test(s)) return s;
  let url;
  try { url = new URL(s); } catch { return null; }
  if (url.hostname !== 'drive.google.com') return null;
  const m = url.pathname.match(/\/file\/d\/([\w-]{20,})/);
  if (m) return m[1];
  const q = url.searchParams.get('id');
  return q && /^[\w-]{20,}$/.test(q) ? q : null;
}

module.exports = { parseFolderHtml, listFolder, extractFileId };
