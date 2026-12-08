const test = require('node:test');
const assert = require('node:assert');
const { parseFolderHtml, extractFileId } = require('./drive');

const entry = (n) => `<div class="flip-entry" id="entry-x"><a href="https://drive.google.com/file/d/${'a'.repeat(25)}${n}/view?usp=drive_web"><div class="flip-entry-title">${n}.mp4</div></a></div>`;

test('sorts 1..10 in number order', () => {
  const html = [10, 2, 1, 9, 3, 8, 4, 7, 5, 6].map(entry).join('');
  assert.deepStrictEqual(parseFolderHtml(html).map((f) => f.name), [1,2,3,4,5,6,7,8,9,10].map((n) => `${n}.mp4`));
});

test('sorts lesson numbers at the end of filenames', () => {
  const names = ['ORDER FLOW -10.mp4', 'GOLD MTF - 01.mp4', 'NASDAQ MTF -2.mp4', 'EROUSD MTF -03.mp4'];
  const html = names.map((name, i) => `<div class="flip-entry"><a href="https://drive.google.com/file/d/${'b'.repeat(25)}${i}/view"><div class="flip-entry-title">${name}</div></a></div>`).join('');
  assert.deepStrictEqual(parseFolderHtml(html).map((f) => f.name), ['GOLD MTF - 01.mp4', 'NASDAQ MTF -2.mp4', 'EROUSD MTF -03.mp4', 'ORDER FLOW -10.mp4']);
});

test('accepts only Drive file links', () => {
  const id = 'A1b2C3d4E5f6G7h8I9j0K1l2';
  assert.strictEqual(extractFileId(`https://drive.google.com/file/d/${id}/view?usp=sharing`), id);
  assert.strictEqual(extractFileId(`https://drive.google.com/open?id=${id}`), id);
  assert.strictEqual(extractFileId(`https://example.com/file/d/${id}/view`), null);
  assert.strictEqual(extractFileId(`https://drive.google.com/drive/folders/${id}`), null);
});
