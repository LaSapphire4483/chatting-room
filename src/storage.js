import { check, line } from './rules.js';
import { restore } from './state.js';
const key = 'masquerade-v1:' + location.pathname;
let previous = null;
export function loadDB() {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  const db = JSON.parse(raw);
  check(Array.isArray(db.games) && Array.isArray(db.templates));
  db.games.forEach(restore);
  for (const t of [db.draft, ...db.templates]) {
    check(line(t.label, 60) && Array.isArray(t.slots) && t.slots.length <= 26);
    for (const x of t.slots)
      check(typeof x.enabled === 'boolean' && typeof x.name === 'string' && typeof x.memo === 'string');
  }
  previous = raw;
  return db;
}
export function saveDB(db) {
  check(localStorage.getItem(key) === previous, '其他窗口已更新，请先导出当前局，再刷新');
  const raw = JSON.stringify(db);
  localStorage.setItem(key, raw);
  previous = raw;
}
export function download(file, content) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([content], { type: file.endsWith('csv') ? 'text/csv' : 'application/json' }),
  );
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
