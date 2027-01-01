/** Finding apps and files. Kept apart from Electron, so it can be tested on its own. */
const fs = require('node:fs');
const path = require('node:path');

const fold = (s) => s.normalize('NFKC').toLowerCase().replace(/[\s_\-.]+/g, ' ').trim();
/** The same program has different names on different computers. */
const SAME = [
  ['calculator', '電卓', 'gnome calculator', 'kcalc'], ['notepad', 'メモ帳', 'textedit', 'テキストエディット', 'text editor', 'gedit'], ['settings', '設定', 'system settings', 'システム設定', 'system preferences'],
  ['file explorer', 'エクスプローラー', 'explorer', 'finder', 'files'], ['camera', 'カメラ', 'photo booth'], ['photos', 'フォト', '写真'], ['clock', 'クロック', '時計'], ['paint', 'ペイント'], ['terminal', 'ターミナル', 'windows terminal', 'command prompt', 'コマンド プロンプト'],
  ['mail', 'メール', 'outlook'], ['calendar', 'カレンダー'], ['notes', 'メモ', 'sticky notes', '付箋'], ['browser', 'ブラウザ', 'google chrome', 'microsoft edge', 'safari', 'firefox'], ['vs code', 'visual studio code', 'code'], ['chrome', 'google chrome', 'クローム'], ['edge', 'microsoft edge', 'エッジ'],
  ['word', 'microsoft word', 'ワード'], ['excel', 'microsoft excel', 'エクセル'], ['powerpoint', 'microsoft powerpoint', 'パワーポイント'], ['snipping tool', 'snip and sketch', '切り取り & スケッチ'], ['task manager', 'タスク マネージャー', 'activity monitor'], ['app store', 'microsoft store', 'store'], ['music', 'ミュージック', 'media player'],
];

function rank(name, want) {
  const a = fold(name); const b = fold(want);
  if (!b) return 0;
  if (a === b) return 100;
  if (a.split(' ').join('') === b.split(' ').join('')) return 96;
  if (a.startsWith(`${b} `)) return 84;
  if (` ${a} `.includes(` ${b} `)) return 74;
  if (b.length > 3 && a.startsWith(b)) return 66;
  const ws = b.split(' ');
  if (ws.length > 1 && ws.every((w) => a.includes(w))) return 60;
  return b.length > 4 && a.includes(b) ? 50 : 0;
}

/** apps: [{ name }]. Returns the best match and, when unsure, some near ones. */
function pickApp(apps, want) {
  const names = [want, ...SAME.filter((g) => g.some((x) => fold(x) === fold(want))).flat()];
  const all = apps.map((a) => ({ a, s: Math.max(...names.map((n, i) => rank(a.name, n) - (i ? 5 : 0))) - (/uninstall|アンインストール|readme|help|manual|website/i.test(a.name) ? 60 : 0) - a.name.length / 50 }))
    .filter((x) => x.s > 40).sort((x, y) => y.s - x.s);
  return all.length ? { app: all[0].a, sure: all[0].s > 64 } : { app: null, sure: false };
}

const IGNORE = /^(node_modules|\..*|__pycache__|venv|dist|build|Library|AppData|\$RECYCLE\.BIN)$/;
/** Programs are opened as apps, by name, never as files found by a loose search. */
const PROGRAM = /\.(exe|msi|bat|cmd|com|scr|ps1|vbs|vbe|js|jse|wsf|hta|cpl|jar|reg|lnk|url|app|command|sh|bash|run|appimage|deb|rpm|dmg|pkg|desktop|workflow|action|py|pyw)$/i;
const KIND = { pdf: /\.pdf$/i, spreadsheet: /\.(xlsx?|csv|ods|numbers)$/i, presentation: /\.(pptx?|odp|key)$/i, slides: /\.(pptx?|odp|key)$/i, photo: /\.(png|jpe?g|heic|gif|webp)$/i, picture: /\.(png|jpe?g|heic|gif|webp)$/i, document: /\.(docx?|odt|pdf|txt|md|rtf)$/i, essay: /\.(docx?|odt|pdf|txt|md|rtf)$/i, report: /\.(docx?|odt|pdf|txt|md|rtf)$/i };

/** Looks through the given folders, a few levels deep, for names that match. Newest first among equals. */
async function findFiles(roots, query, { limit = 8, depth = 5, most = 60000 } = {}) {
  let want = query.normalize('NFKC').trim();
  const kindWord = Object.keys(KIND).find((k) => new RegExp(`\\b${k}s?$`, 'i').test(want));
  if (kindWord) want = want.replace(new RegExp(`\\s*${kindWord}s?$`, 'i'), '');
  const ext = path.extname(want).toLowerCase();
  const stem = ext ? want.slice(0, -ext.length) : want;
  const out = []; let seen = 0;
  const queue = roots.map((dir) => ({ dir, level: 0 }));
  while (queue.length && seen < most) {
    const { dir, level } = queue.shift();
    let items;
    try { items = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const it of items) {
      seen++;
      if (IGNORE.test(it.name) || it.isSymbolicLink()) continue;
      const full = path.join(dir, it.name);
      if (it.isDirectory()) { if (level < depth && !/\.app$/i.test(it.name)) queue.push({ dir: full, level: level + 1 }); continue; }
      if (!it.isFile() || PROGRAM.test(it.name)) continue;
      const e = path.extname(it.name);
      if (ext && e.toLowerCase() !== ext) continue;
      let s = stem ? rank(e ? it.name.slice(0, -e.length) : it.name, stem) : kindWord ? 50 : 0;
      if (!s) continue;
      if (kindWord) s += KIND[kindWord].test(it.name) ? 12 : stem ? -25 : -60;
      if (s > 20) out.push({ path: full, name: it.name, s });
    }
  }
  const stamped = await Promise.all(out.sort((a, b) => b.s - a.s).slice(0, 60).map(async (f) => { try { const st = await fs.promises.stat(f.path); return { ...f, size: st.size, when: st.mtimeMs }; } catch { return null; } }));
  return stamped.filter(Boolean).sort((a, b) => Math.round((b.s - a.s) / 8) || b.when - a.when).slice(0, limit).map(({ s, ...f }) => f);
}

/** A safe file name that never replaces an existing file. */
function freshName(dir, name, ext) {
  const base = name.normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80) || 'Tada';
  const safe = /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base) ? `${base}_` : base;
  for (let i = 1; ; i++) {
    const file = path.join(dir, `${safe}${i > 1 ? ` (${i})` : ''}${ext}`);
    if (!fs.existsSync(file)) return file;
  }
}

module.exports = { pickApp, findFiles, freshName, PROGRAM };
