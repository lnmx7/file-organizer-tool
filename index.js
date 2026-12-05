#!/usr/bin/env node
'use strict';
/* Lnmx File Organizer — بدون أي حزم خارجية */
if (parseInt(process.versions.node, 10) < 14) {
  console.log('Node.js 14 or newer is required / لازم Node.js 14 أو أحدث: https://nodejs.org');
  process.exit(1);
}
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const L = require('./lib');

const CONF = path.join(__dirname, 'organizer.config.json');
const T = {
  en: {
    title: 'File Organizer', menu: ['Organize a folder by file type', 'Organize a folder by date (year-month)', 'Organize by type, then date', 'Find duplicate files and move them aside', 'Undo the last operation', 'Change language', 'Exit'],
    pick: 'Choose', bad: 'Invalid choice', folder: 'Folder path (drag the folder here, Enter = ', noFolder: 'Folder not found', notDir: 'This is not a folder', unsafe: 'This folder is protected (drive root, home folder or a system folder). Pick a specific folder.', self: 'You cannot organize the tool\'s own folder.',
    nothing: 'Nothing to do — the folder is already organized.', preview: 'Preview', files: 'files', moveTo: 'will go to', more: 'and {n} more', ok: 'Apply these changes?', yn: '(y/n)', cancel: 'Cancelled — nothing was changed.',
    done: 'Done: {n} file(s) moved.', failed: '{n} file(s) were skipped:', undoHint: 'You can undo this from the menu (option 5).', recursive: 'Search inside sub-folders too?', dupNone: 'No duplicate files found.', dupFound: 'Found {g} group(s), {n} duplicate file(s) ({s}). The oldest copy of each stays; the rest go to "{d}".',
    undoNone: 'Nothing to undo.', undoDone: 'Undone: {r} file(s) restored, {s} skipped.', lang: '1) English   2) العربية', press: 'Press Enter to continue', bye: 'Bye!', reclaim: 'Space you can free'
  },
  ar: {
    title: 'منظّم الملفات', menu: ['تنظيم مجلد حسب نوع الملفات', 'تنظيم مجلد حسب التاريخ (سنة-شهر)', 'تنظيم حسب النوع ثم التاريخ', 'البحث عن الملفات المكررة ونقلها جانباً', 'التراجع عن آخر عملية', 'تغيير اللغة', 'خروج'],
    pick: 'اختر', bad: 'اختيار غير صحيح', folder: 'مسار المجلد (اسحب المجلد هنا، Enter = ', noFolder: 'المجلد غير موجود', notDir: 'هذا مو مجلد', unsafe: 'هذا المجلد محمي (جذر القرص أو مجلد المستخدم أو مجلد نظام). اختر مجلداً محدداً.', self: 'ما تقدر تنظّم مجلد الأداة نفسها.',
    nothing: 'ما في شي يحتاج تنظيم — المجلد منظّم أصلاً.', preview: 'معاينة', files: 'ملف', moveTo: 'سيروح إلى', more: 'و {n} أخرى', ok: 'تنفيذ هذه التغييرات؟', yn: '(ن/لا)', cancel: 'تم الإلغاء — ما تغيّر شي.',
    done: 'تم: انتقل {n} ملف.', failed: 'تم تخطي {n} ملف:', undoHint: 'تقدر تتراجع من القائمة (الخيار 5).', recursive: 'تبحث داخل المجلدات الفرعية كمان؟', dupNone: 'ما لقيت ملفات مكررة.', dupFound: 'لقيت {g} مجموعة و {n} ملف مكرر ({s}). تبقى أقدم نسخة من كل ملف والباقي ينتقل إلى "{d}".',
    undoNone: 'ما في شي للتراجع عنه.', undoDone: 'تم التراجع: رجع {r} ملف وتخطّى {s}.', lang: '1) English   2) العربية', press: 'اضغط Enter للمتابعة', bye: 'مع السلامة!', reclaim: 'المساحة اللي تتحرر'
  }
};

function loadConf() { try { return JSON.parse(fs.readFileSync(CONF, 'utf8')) || {}; } catch { return {}; } }
function saveConf(c) { try { fs.writeFileSync(CONF, JSON.stringify(c, null, 1)); } catch { /* مجلد للقراءة فقط */ } }
const conf = loadConf();
let lang = conf.lang === 'ar' || conf.lang === 'en' ? conf.lang : '';
const t = (k, v) => { let s = (T[lang || 'en'][k]); if (Array.isArray(s)) return s; s = String(s); if (v) for (const [a, b] of Object.entries(v)) s = s.replace('{' + a + '}', b); return s; };

/* طابور أسطر: يشتغل صح حتى لو الإدخال جاي من ملف أو pipe */
const rl = readline.createInterface({ input: process.stdin, terminal: false });
const queue = []; let waiter = null, closed = false;
rl.on('line', l => { if (waiter) { const w = waiter; waiter = null; w(l); } else queue.push(l); });
rl.on('close', () => { closed = true; if (waiter) { const w = waiter; waiter = null; w(null); } });
function ask(q) {
  process.stdout.write(q);
  return new Promise(res => { if (queue.length) res(queue.shift()); else if (closed) res(null); else waiter = res; });
}
const yes = s => /^(y|yes|ن|نعم|1)$/i.test(String(s || '').trim());
const fmtSz = n => n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1024).toFixed(1) + ' KB';

async function pickLang() {
  console.log(T.en.lang);
  const a = await ask('> ');
  lang = String(a || '').trim() === '2' ? 'ar' : 'en';
  conf.lang = lang; saveConf(conf);
}

async function askFolder(def) {
  const a = await ask(t('folder') + (def || '.') + '): ');
  if (a === null) return null;
  const p = L.cleanPath(a) || (def ? path.resolve(def) : '');
  if (!p || !fs.existsSync(p)) { console.log('✖ ' + t('noFolder')); return ''; }
  if (!fs.statSync(p).isDirectory()) { console.log('✖ ' + t('notDir')); return ''; }
  if (L.isUnsafeDir(p)) { console.log('✖ ' + t('unsafe')); return ''; }
  if (path.resolve(p) === path.resolve(__dirname)) { console.log('✖ ' + t('self')); return ''; }
  return p;
}

function showPlan(moves, dir) {
  console.log('\n' + t('preview') + ': ' + moves.length + ' ' + t('files'));
  const by = L.summarize(moves, dir);
  for (const [k, n] of Object.entries(by).sort((a, b) => b[1] - a[1])) console.log('  • ' + k + ': ' + n);
  console.log('');
  for (const m of moves.slice(0, 12)) console.log('  ' + path.basename(m.from) + '  →  ' + path.relative(dir, m.to));
  if (moves.length > 12) console.log('  … ' + t('more', { n: moves.length - 12 }));
  console.log('');
}

let DRY = false;
async function runApply(moves, dir, kind, auto) {
  if (!moves.length) { console.log(t('nothing')); return; }
  showPlan(moves, dir);
  if (DRY) return;
  if (!auto) {
    const a = await ask(t('ok') + ' ' + t('yn') + ' ');
    if (!yes(a)) { console.log(t('cancel')); return; }
  }
  const r = L.applyPlan(moves, { kind, dir });
  console.log('✔ ' + t('done', { n: r.done.length }));
  if (r.failed.length) { console.log('⚠ ' + t('failed', { n: r.failed.length })); for (const f of r.failed.slice(0, 8)) console.log('  ' + path.basename(f.from) + ' (' + f.error + ')'); }
  if (r.done.length) console.log(t('undoHint'));
}

async function doOrganize(mode, dirArg, auto) {
  const dl = path.join(os.homedir(), 'Downloads');
  const dir = dirArg || await askFolder(fs.existsSync(dl) ? dl : '');
  if (!dir) return;
  await runApply(L.planOrganize(dir, mode), dir, 'organize', auto);
}

async function doDuplicates(dirArg, auto) {
  const dir = dirArg || await askFolder('');
  if (!dir) return;
  let rec = false;
  if (!auto) rec = yes(await ask(t('recursive') + ' ' + t('yn') + ' '));
  console.log('…');
  const { groups, moves } = L.planDuplicates(dir, rec);
  if (!moves.length) { console.log(t('dupNone')); return; }
  const bytes = groups.reduce((a, g) => a + g.size * g.dups.length, 0);
  console.log(t('dupFound', { g: groups.length, n: moves.length, s: t('reclaim') + ' ' + fmtSz(bytes), d: L.DUP_DIR }));
  await runApply(moves, dir, 'duplicates', auto);
}

function doUndo() {
  const r = L.undoLast();
  console.log(r ? '✔ ' + t('undoDone', { r: r.restored, s: r.skipped }) : t('undoNone'));
}

async function menu() {
  for (;;) {
    console.log('\n══════ Lnmx · ' + t('title') + ' ══════');
    t('menu').forEach((x, i) => console.log('  ' + (i + 1 === 7 ? 0 : i + 1) + ') ' + x));
    const a = await ask(t('pick') + ': ');
    if (a === null) return;
    const c = a.trim();
    try {
      if (c === '1') await doOrganize('type');
      else if (c === '2') await doOrganize('date');
      else if (c === '3') await doOrganize('both');
      else if (c === '4') await doDuplicates();
      else if (c === '5') doUndo();
      else if (c === '6') await pickLang();
      else if (c === '0') { console.log(t('bye')); return; }
      else console.log('✖ ' + t('bad'));
    } catch (e) { console.log('✖ ' + e.message); }
  }
}

/* وضع سطر الأوامر: node index.js "مجلد" [--type|--date|--both|--dups] [--yes] [--undo] */
async function main() {
  const args = process.argv.slice(2);
  if (!lang) { if (args.length) lang = 'en'; else await pickLang(); }
  if (args.includes('--undo')) { doUndo(); return; }
  const folder = args.find(a => !a.startsWith('--'));
  if (folder) {
    const dir = L.cleanPath(folder);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) { console.log('✖ ' + t('noFolder')); process.exitCode = 1; return; }
    if (L.isUnsafeDir(dir) || dir === path.resolve(__dirname)) { console.log('✖ ' + t('unsafe')); process.exitCode = 1; return; }
    const auto = args.includes('--yes'); DRY = args.includes('--dry');
    if (args.includes('--dups')) await doDuplicates(dir, auto);
    else await doOrganize(args.includes('--both') ? 'both' : args.includes('--date') ? 'date' : 'type', dir, auto);
    return;
  }
  await menu();
}

main().then(() => rl.close(), e => { console.log('✖ ' + e.message); rl.close(); process.exitCode = 1; });
