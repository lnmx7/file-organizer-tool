'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const CATS = {
  Images: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'ico', 'heic', 'tiff', 'avif'],
  Videos: ['mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'webm', 'm4v', '3gp'],
  Audio: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'wma', 'opus'],
  Documents: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt', 'csv', 'md', 'epub'],
  Archives: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso'],
  Code: ['js', 'mjs', 'cjs', 'ts', 'json', 'html', 'css', 'py', 'java', 'c', 'cpp', 'cs', 'go', 'rs', 'php', 'sh', 'bat', 'sql', 'yml', 'yaml', 'xml'],
  Programs: ['exe', 'msi', 'apk', 'dmg', 'deb', 'appimage'],
  Fonts: ['ttf', 'otf', 'woff', 'woff2'],
};
const EXT2CAT = {};
for (const [c, list] of Object.entries(CATS)) for (const e of list) EXT2CAT[e] = c;

const DUP_DIR = '_Duplicates';
const HISTORY_FILE = path.join(__dirname, 'history.json');
const HISTORY_MAX = 20;

function categoryOf(name) {
  const m = /\.([^.\\/]+)$/.exec(name);
  return (m && EXT2CAT[m[1].toLowerCase()]) || 'Other';
}

function two(n) { return String(n).padStart(2, '0'); }
function monthOf(date) { return date.getFullYear() + '-' + two(date.getMonth() + 1); }

/* يشيل علامات التنصيص والمسافات (لو سحبت المجلد داخل الـ cmd) */
function cleanPath(p) {
  let s = String(p || '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) s = s.slice(1, -1).trim();
  if (s === '~') s = os.homedir();
  else if (s.startsWith('~/') || s.startsWith('~\\')) s = path.join(os.homedir(), s.slice(2));
  return s ? path.resolve(s) : '';
}

/* مجلدات ما نسمح بتنظيمها: جذر القرص، مجلد المستخدم نفسه، مجلدات النظام */
function isUnsafeDir(dir) {
  const d = path.resolve(dir);
  if (path.parse(d).root === d) return true;
  if (d === path.resolve(os.homedir())) return true;
  const low = d.toLowerCase().replace(/\\/g, '/');
  const bad = ['c:/windows', 'c:/program files', 'c:/program files (x86)', '/bin', '/sbin', '/usr', '/etc', '/var', '/boot', '/lib', '/system', '/library', '/applications'];
  return bad.some(b => low === b || low.startsWith(b + '/'));
}

function exists(p) { try { fs.lstatSync(p); return true; } catch { return false; } }

function uniquePath(target, taken) {
  const key = p => (process.platform === 'win32' || process.platform === 'darwin') ? p.toLowerCase() : p;
  if (!exists(target) && !taken.has(key(target))) { taken.add(key(target)); return target; }
  const dir = path.dirname(target);
  const ext = path.extname(target);
  const base = path.basename(target, ext);
  for (let i = 1; i < 100000; i++) {
    const t = path.join(dir, base + ' (' + i + ')' + ext);
    if (!exists(t) && !taken.has(key(t))) { taken.add(key(t)); return t; }
  }
  throw new Error('cannot find a free name for ' + target);
}

const SKIP_RE = /\.(crdownload|part|partial|tmp|download|opdownload|aria2)$|^(desktop\.ini|thumbs\.db|\.ds_store)$/i;
function listFiles(dir, recursive) {
  const out = [];
  const walk = d => {
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name.startsWith('.')) continue;
      const full = path.join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) { if (recursive && e.name !== DUP_DIR) walk(full); continue; }
      if (e.isFile() && !SKIP_RE.test(e.name)) out.push(full);
    }
  };
  walk(dir);
  return out;
}

/* mode: type | date | both — يرجع خطة النقل بدون ما ينفذ شي */
function planOrganize(dir, mode) {
  const taken = new Set();
  const moves = [];
  for (const file of listFiles(dir, false)) {
    const name = path.basename(file);
    const st = fs.statSync(file);
    const parts = [];
    if (mode === 'type' || mode === 'both') parts.push(categoryOf(name));
    if (mode === 'date' || mode === 'both') parts.push(monthOf(st.mtime));
    const to = uniquePath(path.join(dir, ...parts, name), taken);
    if (to !== file) moves.push({ from: file, to });
  }
  return moves;
}

function hashFile(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.allocUnsafe(1 << 20);
  try {
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

/* يلقى الملفات المتطابقة بالمحتوى (نفس الحجم ثم SHA-256) ويبقي أقدم نسخة */
function planDuplicates(dir, recursive) {
  const files = listFiles(dir, !!recursive);
  const bySize = new Map();
  for (const f of files) {
    let s;
    try { s = fs.statSync(f); } catch { continue; }
    if (s.size === 0) continue;
    if (!bySize.has(s.size)) bySize.set(s.size, []);
    bySize.get(s.size).push({ f, t: s.mtimeMs, size: s.size });
  }
  const groups = [];
  for (const list of bySize.values()) {
    if (list.length < 2) continue;
    const byHash = new Map();
    for (const it of list) {
      let h;
      try { h = hashFile(it.f); } catch { continue; }
      if (!byHash.has(h)) byHash.set(h, []);
      byHash.get(h).push(it);
    }
    for (const g of byHash.values()) {
      if (g.length < 2) continue;
      g.sort((a, b) => a.t - b.t || a.f.localeCompare(b.f));
      groups.push({ keep: g[0].f, size: g[0].size, dups: g.slice(1).map(x => x.f) });
    }
  }
  const taken = new Set();
  const moves = [];
  for (const g of groups) for (const f of g.dups) moves.push({ from: f, to: uniquePath(path.join(dir, DUP_DIR, path.basename(f)), taken) });
  return { groups, moves };
}

function moveFile(from, to) {
  try { fs.renameSync(from, to); }
  catch (e) {
    if (e.code !== 'EXDEV') throw e;
    fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
    fs.unlinkSync(from);
  }
}

function mkdirTracked(dir, created) {
  const missing = [];
  let d = dir;
  while (!exists(d)) { missing.push(d); const p = path.dirname(d); if (p === d) break; d = p; }
  fs.mkdirSync(dir, { recursive: true });
  for (const m of missing.reverse()) created.push(m);
}

function loadHistory(file) {
  try { const j = JSON.parse(fs.readFileSync(file || HISTORY_FILE, 'utf8')); return Array.isArray(j) ? j : []; } catch { return []; }
}
function saveHistory(list, file) {
  const f = file || HISTORY_FILE;
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list.slice(-HISTORY_MAX), null, 1));
  fs.renameSync(tmp, f);
}

/* ينفذ الخطة ويسجل العملية للتراجع. يرجع {done, failed} */
function applyPlan(moves, meta, historyFile) {
  const done = [], failed = [], created = [];
  for (const m of moves) {
    try {
      if (!exists(m.from)) throw new Error('missing');
      if (exists(m.to)) throw new Error('target exists');
      mkdirTracked(path.dirname(m.to), created);
      moveFile(m.from, m.to);
      done.push(m);
    } catch (e) { failed.push({ ...m, error: e.message }); }
  }
  if (done.length) {
    const h = loadHistory(historyFile);
    h.push({ id: Date.now(), time: new Date().toISOString(), kind: (meta && meta.kind) || 'organize', dir: (meta && meta.dir) || '', moves: done, created });
    saveHistory(h, historyFile);
  }
  return { done, failed };
}

/* يرجع كل شي لمكانه الأصلي ويحذف المجلدات الفاضية اللي أنشأتها الأداة */
function undoLast(historyFile) {
  const h = loadHistory(historyFile);
  const last = h[h.length - 1];
  if (!last) return null;
  let restored = 0, skipped = 0;
  for (const m of [...last.moves].reverse()) {
    try {
      if (!exists(m.to) || exists(m.from)) { skipped++; continue; }
      mkdirTracked(path.dirname(m.from), []);
      moveFile(m.to, m.from);
      restored++;
    } catch { skipped++; }
  }
  for (const d of [...(last.created || [])].reverse()) { try { fs.rmdirSync(d); } catch { /* مو فاضي */ } }
  h.pop();
  saveHistory(h, historyFile);
  return { restored, skipped, dir: last.dir, kind: last.kind, time: last.time };
}

function summarize(moves, dir) {
  const by = {};
  for (const m of moves) {
    const rel = path.relative(dir, m.to).split(path.sep)[0];
    by[rel] = (by[rel] || 0) + 1;
  }
  return by;
}

module.exports = { CATS, DUP_DIR, categoryOf, cleanPath, isUnsafeDir, planOrganize, planDuplicates, applyPlan, undoLast, loadHistory, summarize, uniquePath, HISTORY_FILE };
