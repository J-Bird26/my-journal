// My Journal - main process (windows, storage, encryption, photos, reminders, backups, PDF, Claude)
const { app, BrowserWindow, ipcMain, dialog, protocol, Tray, Menu, Notification,
  nativeImage, shell, safeStorage, powerMonitor, powerSaveBlocker, session, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');
const AdmZip = require('adm-zip');
const drive = require('./drive');
const vault = require('./vault');
const ai = require('./ai');
const SyncCore = require('../renderer/js/shared/sync-core.js');
const JournalDav = require('../renderer/js/shared/webdav.js');
const Littlebird = require('../renderer/js/shared/littlebird.js');
const JournalInbox = require('../renderer/js/shared/inbox-parse.js');
const os = require('os');
const http = require('http');

app.setAppUserModelId('com.myjournal.app');
protocol.registerSchemesAsPrivileged([
  { scheme: 'journal', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
]);
if (process.env.JOURNAL_DATA_DIR) app.setPath('userData', process.env.JOURNAL_DATA_DIR);

let win = null, tray = null, quitting = false;
let state = null;      // whole journal (notebooks, entries, settings) once unlocked
let dataKey = null;    // encryption key while unlocked (null when not encrypted or locked)

const dataDir = () => app.getPath('userData');
const dataFile = () => path.join(dataDir(), 'journal.json');
const prefsFile = () => path.join(dataDir(), 'prefs.json');
const lockFile = () => path.join(dataDir(), 'lock.json');
const mediaDir = () => path.join(dataDir(), 'images');

// settings that must work even while the journal is locked (look, reminders, backup)
const PUBLIC_KEYS = ['theme', 'accent', 'uiFont', 'titleFont', 'entryFont', 'entrySize', 'paper', 'reminders',
  'closeToTray', 'startWithWindows', 'backup', 'autoLockMinutes'];

const readJSON = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return d; } };
function writeAtomic(file, buf) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, buf);
  if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
  fs.renameSync(tmp, file);
}
const lockInfo = () => readJSON(lockFile(), null);
const isEncrypted = () => !!(lockInfo() && lockInfo().enabled);
const prefs = () => (state && state.settings) || readJSON(prefsFile(), {}) || {};

// ---------- storage ----------
function readJournalFile(file) {
  const buf = fs.readFileSync(file);
  if (vault.isSealed(buf)) {
    if (!dataKey) throw new Error('locked');
    return JSON.parse(vault.open(dataKey, buf).toString('utf8'));
  }
  return JSON.parse(buf.toString('utf8'));
}

function loadState() {
  fs.mkdirSync(mediaDir(), { recursive: true });
  if (!fs.existsSync(dataFile())) { state = null; return null; }
  try { state = readJournalFile(dataFile()); }
  catch (e) {
    if (e.message === 'locked') throw e;
    try { state = readJournalFile(dataFile() + '.bak'); } catch (_) { state = null; }
  }
  return state;
}

function saveState(next) {
  state = next;
  const plain = Buffer.from(JSON.stringify(state));
  writeAtomic(dataFile(), dataKey ? vault.seal(dataKey, plain) : plain);
  const pub = {};
  for (const k of PUBLIC_KEYS) if (state.settings && state.settings[k] !== undefined) pub[k] = state.settings[k];
  fs.writeFileSync(prefsFile(), JSON.stringify(pub));
  updateLoginItem();
  return true;
}

// ---------- media (photos, voice notes, covers) ----------
function writeMedia(name, buf) { fs.writeFileSync(path.join(mediaDir(), name), dataKey ? vault.seal(dataKey, buf) : buf); }
function readMedia(name) {
  const buf = fs.readFileSync(path.join(mediaDir(), name));
  if (vault.isSealed(buf)) { if (!dataKey) throw new Error('locked'); return vault.open(dataKey, buf); }
  return buf;
}
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', webm: 'audio/webm', ogg: 'audio/ogg', m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav' };

function storeImage(buffer, ext) {
  let img = nativeImage.createFromBuffer(buffer);
  let out = buffer;
  let outExt = String(ext || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  if (!img.isEmpty()) {
    const { width } = img.getSize();
    if (width > 2000 || buffer.length > 3 * 1024 * 1024) {
      if (width > 2000) img = img.resize({ width: 2000, quality: 'best' });
      out = img.toJPEG(85); outExt = 'jpg';
    }
  }
  if (!['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(outExt)) outExt = 'png';
  const name = crypto.randomUUID() + '.' + outExt;
  writeMedia(name, out);
  return name;
}

// ---------- encryption on/off ----------
// oldKey: the key the files are sealed with now (null = plain); newKey: null = make plain
function reencryptAll(oldKey, newKey) {
  for (const f of fs.readdirSync(mediaDir())) {
    const p = path.join(mediaDir(), f);
    let buf = fs.readFileSync(p);
    if (vault.isSealed(buf)) buf = vault.open(oldKey, buf);
    fs.writeFileSync(p, newKey ? vault.seal(newKey, buf) : buf);
  }
  dataKey = newKey;
  if (state) saveState(state);
  // remove leftover copies that could hold the old form
  for (const f of [dataFile() + '.bak', dataFile() + '.tmp']) { try { fs.unlinkSync(f); } catch (_) {} }
  try { fs.rmSync(path.join(dataDir(), 'before-restore'), { recursive: true, force: true }); } catch (_) {}
}

// ---------- sync with other devices ----------
const reuploadFile = () => path.join(dataDir(), 'media-reupload');
function markReupload() { try { fs.writeFileSync(reuploadFile(), '1'); } catch (_) {} }
// ---------- Synology (WebDAV) ----------
const synFile = () => path.join(dataDir(), 'synology.bin');
function readSyn() {
  try { const raw = fs.readFileSync(synFile()); return JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8')); } catch (_) { return null; }
}
function writeSyn(cfg) {
  if (!cfg) { try { fs.unlinkSync(synFile()); } catch (_) {} return; }
  const txt = JSON.stringify(cfg);
  fs.writeFileSync(synFile(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(txt) : Buffer.from(txt));
}
function synDav() { const c = readSyn(); if (!c) throw new Error('Connect your Synology first (Settings > Backup).'); return JournalDav.make(c, fetch); }
const syncProvider = () => ((prefs().sync || {}).provider) || (readSyn() ? 'synology' : 'google');
async function synBackupNow() {
  const d = synDav();
  const folder = await d.folder('My Journal Backups');
  const name = backupName();
  await d.put(folder, name, makeBackupZip());
  const files = (await d.list(folder)).filter(f => /\.zip$/.test(f.name)).sort((a, b) => b.name.localeCompare(a.name));
  for (const f of files.slice(15)) await d.remove(f.id).catch(() => {});
  return name;
}
async function synList() { const d = synDav(); const folder = await d.folder('My Journal Backups'); return (await d.list(folder)).filter(f => /\.zip$/.test(f.name)).sort((a, b) => b.name.localeCompare(a.name)); }
function normSyn(cfg, old) {
  cfg = { url: String(cfg.url || '').trim().replace(/\/+$/, ''), user: String(cfg.user || '').trim(), pass: String(cfg.pass || ''), folder: String(cfg.folder || 'home/MyJournal').trim() };
  if (!cfg.pass && old && old.url === cfg.url && old.user === cfg.user) cfg.pass = old.pass;
  return cfg;
}
// ---------- Littlebird (work memory, through its MCP server) ----------
const lbFile = () => path.join(dataDir(), 'littlebird.bin');
function readLb() { try { const raw = fs.readFileSync(lbFile()); return JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8')); } catch (_) { return null; } }
function writeLb(a) {
  if (!a) { try { fs.unlinkSync(lbFile()); } catch (_) {} lbClient = null; return; }
  const txt = JSON.stringify(a);
  fs.writeFileSync(lbFile(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(txt) : Buffer.from(txt));
}
let lbClient = null;
const lb = () => lbClient || (lbClient = Littlebird.client(fetch, { get: async () => readLb(), set: async (a) => writeLb(a) }, app.getVersion()));
function lbSignIn() {
  const b64u = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const verifier = b64u(crypto.randomBytes(48));
  const challenge = b64u(crypto.createHash('sha256').update(verifier).digest());
  const stateTok = b64u(crypto.randomBytes(16));
  return new Promise((resolve, reject) => {
    let meta = null, client = null, redirect = '';
    const page = (msg) => `<html><body style="font-family:Segoe UI,sans-serif;background:#0d0f14;color:#e8e6f0;display:flex;align-items:center;justify-content:center;height:100vh"><div style="text-align:center"><h1>My Journal</h1><p style="font-size:18px">${msg}</p></div></body></html>`;
    const server = http.createServer(async (req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/') { res.writeHead(404); res.end(); return; }
      try {
        if (u.searchParams.get('state') !== stateTok) throw new Error('Sign-in did not match. Please try again.');
        if (u.searchParams.get('error')) throw new Error('Littlebird said: ' + (u.searchParams.get('error_description') || u.searchParams.get('error')));
        writeLb(await Littlebird.exchange(fetch, meta, client, u.searchParams.get('code'), verifier, redirect));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(page('You are connected to Littlebird! You can close this tab and go back to My Journal.'));
        server.close(); resolve(true);
      } catch (e) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(page('Something went wrong: ' + String(e.message).replace(/</g, '&lt;')));
        server.close(); reject(e);
      }
    });
    server.listen(0, '127.0.0.1', async () => {
      try {
        redirect = `http://127.0.0.1:${server.address().port}/`;
        meta = await Littlebird.discover(fetch);
        client = await Littlebird.register(fetch, meta, redirect);
        shell.openExternal(Littlebird.authUrl(meta, client, redirect, challenge, stateTok));
      } catch (e) { server.close(); reject(e); }
    });
    setTimeout(() => { try { server.close(); } catch (_) {} reject(new Error('Littlebird sign-in timed out. Please try again.')); }, 5 * 60 * 1000);
  });
}
// ---------- OneDrive (the OneDrive folder Windows keeps in sync) ----------
function oneDriveDir() {
  const c = [process.env.JOURNAL_ONEDRIVE, process.env.OneDriveConsumer, process.env.OneDrive, path.join(app.getPath('home'), 'OneDrive')].filter(Boolean);
  for (const d of c) { try { if (fs.statSync(d).isDirectory()) return d; } catch (_) {} }
  return null;
}
// the same folder / list / download / put helpers as Google Drive and Synology, on a plain folder
function folderStore(rootDir) {
  const root = path.join(rootDir, 'My Journal');
  return {
    async folder(name, parentId) { const d = path.join(parentId || root, name); fs.mkdirSync(d, { recursive: true }); return d; },
    async list(dir) {
      return fs.readdirSync(dir, { withFileTypes: true }).filter(f => f.isFile() && !f.name.endsWith('.tmp')).map(f => {
        const p = path.join(dir, f.name); const st = fs.statSync(p);
        return { id: p, name: f.name, size: st.size, modifiedTime: st.mtime.toISOString(), createdTime: st.birthtime.toISOString() };
      });
    },
    async download(id) { return new Uint8Array(fs.readFileSync(id)); },
    async put(dir, name, bytes) { const p = path.join(dir, name); fs.writeFileSync(p + '.tmp', Buffer.from(bytes)); fs.renameSync(p + '.tmp', p); return p; }
  };
}
function oneDriveStore() { const d = oneDriveDir(); if (!d) throw new Error('OneDrive was not found on this PC. Sign in to OneDrive in Windows first.'); return folderStore(d); }
function syncEnv() {
  return {
    drive: syncProvider() === 'synology' ? synDav() : syncProvider() === 'onedrive' ? oneDriveStore() : drive.syncDrive(dataDir()),
    getLock: () => { const l = lockInfo(); return l; },
    writeLock: (l) => fs.writeFileSync(lockFile(), JSON.stringify(l)),
    currentKey: () => dataKey,
    unwrap: (secret, w) => vault.unwrap(secret, w),
    open: (key, bytes) => vault.open(key, Buffer.from(bytes)),
    rekey: (newKey, lock) => {
      if (!state) loadState();
      reencryptAll(dataKey, newKey);
      if (lock && lock.enabled) fs.writeFileSync(lockFile(), JSON.stringify(lock));
      else fs.writeFileSync(lockFile(), JSON.stringify({ enabled: false, updatedAt: (lock && lock.updatedAt) || new Date().toISOString() }));
    },
    getState: () => state || loadState(),
    setState: (s) => saveState(s),
    sealJournal: (s) => { const plain = Buffer.from(JSON.stringify(s)); return dataKey ? vault.seal(dataKey, plain) : plain; },
    listMedia: () => fs.readdirSync(mediaDir()),
    readMediaRaw: (n) => fs.readFileSync(path.join(mediaDir(), path.basename(n))),
    writeMediaRaw: (n, b) => fs.writeFileSync(path.join(mediaDir(), path.basename(n)), Buffer.from(b)),
    mediaNeedsReupload: () => fs.existsSync(reuploadFile()),
    clearMediaReupload: () => { try { fs.unlinkSync(reuploadFile()); } catch (_) {} },
    progress: (t) => send('app:sync-progress', t)
  };
}

// ---------- window ----------

// ---------- inbox folder: Littlebird (or anything) drops .md/.json files here and they become entries ----------
// Same idea as Nest's NestInbox. The page adds the entries through its normal save (so encryption and sync work),
// then tells us to move each file to processed\ (or failed\ with a .why.txt). Nothing here reads Littlebird itself.
const inboxDir = () => process.env.JOURNAL_INBOX || path.join(os.homedir(), 'MyJournalInbox');
const inboxBusy = new Map(); // file name -> when it was handed to the page
function inboxEnsure() {
  const d = inboxDir();
  for (const sub of ['', 'processed', 'failed']) fs.mkdirSync(path.join(d, sub), { recursive: true });
  return d;
}
function inboxMove(name, ok, why) {
  const d = inboxDir(), from = path.join(d, path.basename(name));
  if (!fs.existsSync(from)) return;
  let to = path.join(d, ok ? 'processed' : 'failed', path.basename(name));
  if (fs.existsSync(to)) to = to.replace(/(\.[^.]+)$/, '-' + Date.now() + '$1');
  fs.renameSync(from, to);
  if (!ok) fs.writeFileSync(to + '.why.txt', String(why || 'Unknown problem') + '\r\n');
}
function inboxTake() {
  const d = inboxEnsure();
  const out = [];
  for (const name of fs.readdirSync(d).sort()) {
    const f = path.join(d, name);
    let st; try { st = fs.statSync(f); } catch (_) { continue; }
    if (inboxBusy.has(name) && Date.now() - inboxBusy.get(name) > 2 * 60 * 1000) inboxBusy.delete(name);
    if (!st.isFile() || inboxBusy.has(name) || /^[.~]/.test(name) || /\.(tmp|part|crdownload)$/i.test(name)) continue;
    if (Date.now() - st.mtimeMs < 1500) continue; // still being written
    if (!/\.(md|json|txt)$/i.test(name)) { inboxMove(name, false, 'Only .md and .json files can be added.'); continue; }
    if (st.size > JournalInbox.MAX_BYTES) { inboxMove(name, false, 'The file is over 1 MB.'); continue; }
    try {
      const items = JournalInbox.parse(name, fs.readFileSync(f, 'utf8'));
      inboxBusy.set(name, Date.now());
      out.push({ file: name, items });
    } catch (e) { inboxMove(name, false, e.message); }
    if (out.length >= 25) break;
  }
  return out;
}
let inboxWatcher = null, inboxTimer = null;
function inboxWatch() {
  try {
    const d = inboxEnsure();
    inboxWatcher = fs.watch(d, () => {
      clearTimeout(inboxTimer);
      inboxTimer = setTimeout(() => send('app:inbox', true), 2000);
    });
  } catch (_) { /* the page also checks every minute */ }
}

function createWindow() {
  const p = prefs();
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 900, minHeight: 600, title: 'My Journal',
    icon: path.join(__dirname, '..', 'renderer', 'icon.png'),
    backgroundColor: ['linen', 'blush', 'sage', 'lavender', 'sunshine'].includes(p.theme) ? '#f6f3ee' : '#0d0f14',
    autoHideMenuBar: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, spellcheck: true }
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => { if (!process.argv.includes('--hidden')) win.show(); });
  win.on('close', (e) => {
    if (!quitting && prefs().closeToTray !== false) {
      e.preventDefault();
      win.hide();
      if (isEncrypted()) lockNow();
    }
  });
  win.webContents.on('context-menu', (_e, p2) => {
    const items = [];
    for (const s of p2.dictionarySuggestions || []) items.push({ label: s, click: () => win.webContents.replaceMisspelling(s) });
    if (p2.misspelledWord) items.push({ label: 'Add to dictionary', click: () => win.webContents.session.addWordToSpellCheckerDictionary(p2.misspelledWord) });
    if (items.length) items.push({ type: 'separator' });
    if (p2.isEditable) items.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' });
    else if (p2.selectionText) items.push({ role: 'copy' });
    if (items.length) Menu.buildFromTemplate(items).popup();
  });
  win.on('closed', () => { win = null; });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

// during a quiet session: the PC doesn't go to sleep, and a minimized window keeps its clock
let awakeId = null;
function keepAwake(on) {
  if (on && awakeId === null) awakeId = powerSaveBlocker.start('prevent-app-suspension');
  if (!on && awakeId !== null) { powerSaveBlocker.stop(awakeId); awakeId = null; }
  if (liveWin()) win.webContents.setBackgroundThrottling(!on);
}

function lockNow() {
  if (!isEncrypted()) return;
  state = null; dataKey = null;
  if (liveWin()) win.webContents.reloadIgnoringCache();
}

const liveWin = () => (win && !win.isDestroyed() ? win : null);
function send(ch, data) { const w = liveWin(); if (w && !w.webContents.isDestroyed()) w.webContents.send(ch, data); }
function showWindow() {
  if (!liveWin()) { win = null; createWindow(); }
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', 'renderer', 'icon.png')).resize({ width: 16, height: 16 }));
  tray.setToolTip('My Journal');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open My Journal', click: showWindow },
    { label: 'New entry', click: () => { showWindow(); send('app:new-entry', null); } },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on('click', showWindow);
}

function updateLoginItem() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: !!prefs().startWithWindows, args: ['--hidden'] });
}

// ---------- reminders ----------
const fired = new Set();
const liveNotes = [];
function checkReminders() {
  const now = new Date();
  const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  for (const r of prefs().reminders || []) {
    if (!r.enabled || r.time !== hhmm) continue;
    if (Array.isArray(r.days) && r.days.length && !r.days.includes(now.getDay())) continue;
    const key = r.id + '|' + now.toDateString();
    if (fired.has(key)) continue;
    fired.add(key);
    const n = new Notification({
      title: r.label ? `Time for your ${r.label}` : 'Time to journal',
      body: r.message || 'Take a few minutes to write. 🌸',
      icon: path.join(__dirname, '..', 'renderer', 'icon.png')
    });
    n.on('click', () => { showWindow(); send('app:new-entry', r.notebookId || null); });
    liveNotes.push(n); if (liveNotes.length > 10) liveNotes.shift();
    n.show();
  }
}

// ---------- backups ----------
function makeBackupZip() {
  const zip = new AdmZip();
  if (fs.existsSync(dataFile())) zip.addLocalFile(dataFile());
  if (fs.existsSync(prefsFile())) zip.addLocalFile(prefsFile());
  if (fs.existsSync(lockFile())) zip.addLocalFile(lockFile());
  if (fs.existsSync(mediaDir())) zip.addLocalFolder(mediaDir(), 'images');
  zip.addZipComment('My Journal backup ' + new Date().toISOString() + (isEncrypted() ? ' (encrypted)' : ''));
  return zip.toBuffer();
}
function backupName() {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `MyJournal-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.zip`;
}
async function backupToFolder(folder) {
  const target = path.join(folder, 'My Journal Backups');
  fs.mkdirSync(target, { recursive: true });
  const file = path.join(target, backupName());
  fs.writeFileSync(file, makeBackupZip());
  const all = fs.readdirSync(target).filter(f => /^MyJournal-backup-.*\.zip$/.test(f)).sort();
  for (const f of all.slice(0, Math.max(0, all.length - 15))) fs.unlinkSync(path.join(target, f));
  return file;
}
const backupToDrive = () => drive.uploadBackup(dataDir(), backupName(), makeBackupZip(), 15);

async function autoBackupIfDue() {
  const b = prefs().backup || {};
  if (!b.auto || !state) return;
  if (b.lastAuto && (Date.now() - new Date(b.lastAuto).getTime()) < 23 * 3600 * 1000) return;
  let did = false;
  try {
    if (b.folder && fs.existsSync(b.folder)) { await backupToFolder(b.folder); did = true; }
    if (readSyn()) { await synBackupNow(); did = true; }
    else if (drive.isSignedIn(dataDir())) { await backupToDrive(); did = true; }
  } catch (e) { send('app:toast', 'Automatic backup failed: ' + e.message); return; }
  if (did && state) {
    state.settings.backup = { ...b, lastAuto: new Date().toISOString() };
    saveState(state);
    send('app:state-changed', { backup: state.settings.backup });
  }
}

function restoreFromBuffer(buf) {
  const zip = new AdmZip(buf);
  if (!zip.getEntry('journal.json')) throw new Error('This file is not a My Journal backup.');
  const safety = path.join(dataDir(), 'before-restore');
  fs.mkdirSync(safety, { recursive: true });
  fs.writeFileSync(path.join(safety, backupName()), makeBackupZip());
  const keepBackup = prefs().backup;
  for (const e of zip.getEntries()) {
    if (!e.isDirectory && e.entryName.startsWith('images/')) fs.writeFileSync(path.join(mediaDir(), path.basename(e.entryName)), e.getData());
  }
  fs.writeFileSync(dataFile(), zip.getEntry('journal.json').getData());
  if (zip.getEntry('lock.json')) fs.writeFileSync(lockFile(), zip.getEntry('lock.json').getData());
  else { try { fs.unlinkSync(lockFile()); } catch (_) {} }
  if (zip.getEntry('prefs.json')) {
    const p = JSON.parse(zip.getEntry('prefs.json').getData().toString('utf8'));
    if (keepBackup) p.backup = keepBackup;
    fs.writeFileSync(prefsFile(), JSON.stringify(p));
  }
  state = null; dataKey = null;
  if (liveWin()) setTimeout(() => { if (liveWin()) win.webContents.reloadIgnoringCache(); }, 300);
  return true;
}

// ---------- weather & place (free services, no account needed) ----------
async function getJSON(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'MyJournal/1.0' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
const WMO = { 0: ['Clear', '☀️'], 1: ['Mostly clear', '🌤️'], 2: ['Partly cloudy', '⛅'], 3: ['Cloudy', '☁️'], 45: ['Fog', '🌫️'], 48: ['Fog', '🌫️'],
  51: ['Light drizzle', '🌦️'], 53: ['Drizzle', '🌦️'], 55: ['Drizzle', '🌧️'], 56: ['Freezing drizzle', '🌧️'], 57: ['Freezing drizzle', '🌧️'],
  61: ['Light rain', '🌦️'], 63: ['Rain', '🌧️'], 65: ['Heavy rain', '🌧️'], 66: ['Freezing rain', '🌧️'], 67: ['Freezing rain', '🌧️'],
  71: ['Light snow', '🌨️'], 73: ['Snow', '🌨️'], 75: ['Heavy snow', '❄️'], 77: ['Snow grains', '🌨️'], 80: ['Showers', '🌦️'], 81: ['Showers', '🌧️'], 82: ['Heavy showers', '🌧️'],
  85: ['Snow showers', '🌨️'], 86: ['Snow showers', '❄️'], 95: ['Thunderstorm', '⛈️'], 96: ['Thunderstorm', '⛈️'], 99: ['Thunderstorm', '⛈️'] };

async function weatherFor({ lat, lon, unit }) {
  const f = unit === 'C' ? '' : '&temperature_unit=fahrenheit';
  const j = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${Number(lat)}&longitude=${Number(lon)}&current=temperature_2m,weather_code,is_day${f}`);
  const code = j.current.weather_code;
  let [label, icon] = WMO[code] || ['', '🌡️'];
  if (code <= 1 && j.current.is_day === 0) icon = '🌙';
  return { temp: Math.round(j.current.temperature_2m), unit: unit === 'C' ? 'C' : 'F', label, icon };
}
async function findPlace(name) {
  const j = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&name=${encodeURIComponent(name)}`);
  return (j.results || []).map(r => ({ name: [r.name, r.admin1, r.country_code].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude }));
}
async function detectPlace() {
  const j = await getJSON('https://get.geojs.io/v1/ip/geo.json');
  return { name: [j.city, j.region, j.country_code].filter(Boolean).join(', '), lat: Number(j.latitude), lon: Number(j.longitude) };
}

// ---------- Windows voice typing (presses Win + H for you) ----------
function startDictation() {
  if (process.platform !== 'win32') return false;
  const ps = `Add-Type -Name K -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte b, byte s, uint f, System.UIntPtr e);';
[W.K]::keybd_event(0x5B,0,0,[UIntPtr]::Zero); [W.K]::keybd_event(0x48,0,0,[UIntPtr]::Zero);
[W.K]::keybd_event(0x48,0,2,[UIntPtr]::Zero); [W.K]::keybd_event(0x5B,0,2,[UIntPtr]::Zero)`;
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], { windowsHide: true }, () => {});
  return true;
}

// ---------- IPC ----------
function registerIpc() {
  ipcMain.handle('data:load', () => {
    const lock = lockInfo();
    if (lock && lock.enabled && !dataKey) return { locked: true, platform: 'windows', prefs: readJSON(prefsFile(), {}), hint: lock.hint || '' };
    return { state: loadState(), prefs: readJSON(prefsFile(), {}), version: app.getVersion(), encrypted: isEncrypted(), platform: 'windows' };
  });
  ipcMain.handle('data:save', (_e, next) => { if (isEncrypted() && !dataKey) throw new Error('locked'); return saveState(next); });

  // lock & encryption
  ipcMain.handle('lock:unlock', (_e, { secret, recovery }) => {
    const lock = lockInfo();
    if (!lock || !lock.enabled) return { ok: true };
    const key = recovery ? vault.unwrap(vault.normRecovery(secret), lock.rec) : vault.unwrap(secret, lock.pass);
    if (!key) return { ok: false };
    dataKey = key;
    return { ok: true };
  });
  ipcMain.handle('lock:enable', (_e, { secret, hint }) => {
    if (!secret || String(secret).length < 4) throw new Error('Please use at least 4 characters.');
    if (isEncrypted()) throw new Error('Already on.');
    const key = vault.randomKey();
    const recovery = vault.newRecoveryKey();
    fs.writeFileSync(lockFile(), JSON.stringify({ enabled: true, hint: hint || '', pass: vault.wrap(secret, key), rec: vault.wrap(recovery, key), updatedAt: new Date().toISOString() }));
    markReupload();
    reencryptAll(null, key);
    return { recovery };
  });
  ipcMain.handle('lock:change', (_e, { secret, hint }) => {
    const lock = lockInfo();
    if (!lock || !dataKey) throw new Error('Not locked.');
    if (!secret || String(secret).length < 4) throw new Error('Please use at least 4 characters.');
    lock.pass = vault.wrap(secret, dataKey); lock.hint = hint || ''; lock.updatedAt = new Date().toISOString();
    fs.writeFileSync(lockFile(), JSON.stringify(lock));
    return true;
  });
  ipcMain.handle('lock:new-recovery', () => {
    const lock = lockInfo();
    if (!lock || !dataKey) throw new Error('Not locked.');
    const recovery = vault.newRecoveryKey();
    lock.rec = vault.wrap(recovery, dataKey); lock.updatedAt = new Date().toISOString();
    fs.writeFileSync(lockFile(), JSON.stringify(lock));
    return { recovery };
  });
  ipcMain.handle('lock:disable', () => {
    if (!dataKey) return true;
    reencryptAll(dataKey, null);
    fs.writeFileSync(lockFile(), JSON.stringify({ enabled: false, updatedAt: new Date().toISOString() }));
    markReupload();
    return true;
  });
  ipcMain.handle('calm:on', () => { keepAwake(true); return true; });
  ipcMain.handle('calm:off', () => { keepAwake(false); return true; });
  ipcMain.handle('lock:now', () => { lockNow(); return true; });
  ipcMain.handle('sync:now', async (_e, opts) => {
    const pv = syncProvider();
    if (pv === 'onedrive' ? !oneDriveDir() : pv === 'synology' ? !readSyn() : !drive.isSignedIn(dataDir())) throw new Error(pv === 'onedrive' ? 'OneDrive was not found on this PC. Sign in to OneDrive in Windows first.' : pv === 'synology' ? 'Connect your Synology first (Settings > Backup).' : 'Sign in to Google Drive first (Settings > Backup).');
    if (isEncrypted() && !dataKey) throw new Error('locked');
    const r = await SyncCore.syncNow(syncEnv(), opts || {});
    return { ...r, encrypted: isEncrypted() };
  });

  // media
  ipcMain.handle('image:pick', async (_e, multi) => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose photos', properties: multi === false ? ['openFile'] : ['openFile', 'multiSelections'],
      filters: [{ name: 'Pictures', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'] }] });
    if (r.canceled) return [];
    return r.filePaths.map(p => storeImage(fs.readFileSync(p), path.extname(p).slice(1)));
  });
  ipcMain.handle('image:save', (_e, { data, ext }) => storeImage(Buffer.from(data), ext));
  ipcMain.handle('audio:save', (_e, { data, ext }) => {
    const name = crypto.randomUUID() + '.' + (String(ext || 'webm').replace(/[^a-z0-9]/g, '') || 'webm');
    writeMedia(name, Buffer.from(data));
    return name;
  });

  // PDF
  ipcMain.handle('pdf:export', async (_e, { html, suggestedName }) => {
    const r = await dialog.showSaveDialog(win, { title: 'Save as PDF', defaultPath: path.join(app.getPath('documents'), (suggestedName || 'My Journal') + '.pdf'),
      filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return null;
    const pdf = await renderPdf(html);
    fs.writeFileSync(r.filePath, pdf);
    shell.openPath(r.filePath);
    return r.filePath;
  });

  // backup
  ipcMain.handle('backup:choose-folder', async (_e, start) => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose your backup folder', defaultPath: start || app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('backup:guess-drive-folder', () => {
    const c = [];
    for (const l of 'GHIJKLMNOPQRSTUVWXYZDEF') c.push(l + ':\\My Drive');
    c.push(path.join(app.getPath('home'), 'Google Drive', 'My Drive'), path.join(app.getPath('home'), 'Google Drive'), path.join(app.getPath('home'), 'My Drive'));
    return c.find(p => { try { return fs.existsSync(p); } catch (_) { return false; } }) || null;
  });
  ipcMain.handle('backup:folder-now', (_e, folder) => backupToFolder(folder));
  ipcMain.handle('backup:save-file', async () => {
    const r = await dialog.showSaveDialog(win, { title: 'Save a backup file', defaultPath: path.join(app.getPath('downloads'), backupName()), filters: [{ name: 'My Journal backup', extensions: ['zip'] }] });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, makeBackupZip());
    return r.filePath;
  });
  ipcMain.handle('backup:restore-file', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose a My Journal backup', filters: [{ name: 'Backup', extensions: ['zip'] }], properties: ['openFile'] });
    if (r.canceled) return null;
    return restoreFromBuffer(fs.readFileSync(r.filePaths[0]));
  });
  ipcMain.handle('backup:open-folder', (_e, folder) => shell.openPath(path.join(folder, 'My Journal Backups')));
  ipcMain.handle('lb:status', () => ({ connected: !!readLb() }));
  ipcMain.handle('lb:sign-in', () => lbSignIn());
  ipcMain.handle('lb:sign-out', () => { writeLb(null); return true; });
  ipcMain.handle('lb:tools', () => lb().toolNames());
  ipcMain.handle('inbox:take', () => { if (isEncrypted() && !dataKey) return []; return inboxTake(); });
  ipcMain.handle('inbox:done', (_e, results) => {
    for (const r of results || []) { inboxBusy.delete(r.file); try { inboxMove(r.file, !!r.ok, r.why); } catch (_) {} }
    return true;
  });
  ipcMain.handle('inbox:folder', () => inboxEnsure());
  ipcMain.handle('inbox:waiting', () => { try { return fs.readdirSync(inboxEnsure()).filter(n => /\.(md|json|txt)$/i.test(n)).length; } catch (_) { return 0; } });
  ipcMain.handle('inbox:open', () => shell.openPath(inboxEnsure()));
  ipcMain.handle('nest:drop', (_e, text) => nestDrop(text));
  ipcMain.handle('app:take-link', () => { const u = pendingLink; pendingLink = null; return u; });
  ipcMain.handle('lb:add', (_e, p) => lb().add(String((p || {}).title || ''), String((p || {}).text || '')));
  ipcMain.handle('od:status', () => ({ folder: oneDriveDir() }));
  ipcMain.handle('syn:status', () => { const c = readSyn(); return c ? { connected: true, url: c.url, user: c.user, folder: c.folder } : { connected: false }; });
  ipcMain.handle('syn:connect', async (_e, cfg) => { cfg = normSyn(cfg, readSyn()); await JournalDav.make(cfg, fetch).test(); writeSyn(cfg); return true; });
  ipcMain.handle('syn:forget', () => { writeSyn(null); return true; });
  ipcMain.handle('syn:backup-now', () => synBackupNow());
  ipcMain.handle('syn:list', () => synList());
  ipcMain.handle('syn:restore', async (_e, id) => restoreFromBuffer(Buffer.from(await synDav().download(id))));
  ipcMain.handle('drive:status', () => drive.status(dataDir()));
  ipcMain.handle('drive:sign-in', (_e, creds) => drive.signIn(dataDir(), creds, (url) => shell.openExternal(url)));
  ipcMain.handle('drive:sign-out', () => drive.signOut(dataDir()));
  ipcMain.handle('drive:backup-now', () => backupToDrive());
  ipcMain.handle('drive:list', () => drive.listBackups(dataDir()));
  ipcMain.handle('drive:restore', async (_e, fileId) => restoreFromBuffer(await drive.download(dataDir(), fileId)));

  // weather, place, voice
  ipcMain.handle('place:find', (_e, name) => findPlace(name));
  ipcMain.handle('place:detect', () => detectPlace());
  ipcMain.handle('weather:now', (_e, loc) => weatherFor(loc));
  ipcMain.handle('voice:dictate', () => startDictation());

  // Claude
  ipcMain.handle('ai:has-key', (_e, provider) => ai.hasKey(dataDir(), provider));
  ipcMain.handle('ai:save-key', (_e, key, provider) => ai.saveKey(dataDir(), key, provider));
  ipcMain.handle('ai:test', (_e, p) => ai.test(dataDir(), p));
  ipcMain.handle('ai:reflect', (_e, p) => ai.reflect(dataDir(), p));
  ipcMain.handle('ai:patterns', (_e, p) => ai.patterns(dataDir(), p));
  ipcMain.handle('ai:year', (_e, p) => ai.yearSummary(dataDir(), p));
  ipcMain.handle('ai:tags', (_e, p) => ai.tags(dataDir(), p));
  ipcMain.handle('ai:ask-plan', (_e, p) => ai.askPlan(dataDir(), p));
  ipcMain.handle('ai:ask', (_e, p) => ai.ask(dataDir(), p));
  ipcMain.handle('ai:week', (_e, p) => ai.week(dataDir(), p));
  ipcMain.handle('ai:call', (_e, p) => ai.call(dataDir(), p));
  ipcMain.handle('ai:call-entry', (_e, p) => ai.callEntry(dataDir(), p));

  ipcMain.handle('app:copy-text', (_e, t) => { clipboard.writeText(String(t || '')); return true; });
  ipcMain.handle('app:open-external', (_e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });
  ipcMain.handle('app:notify-test', () => {
    new Notification({ title: 'My Journal', body: 'Reminders are working. 🌸', icon: path.join(__dirname, '..', 'renderer', 'icon.png') }).show();
  });
}

async function renderPdf(html) {
  const w = new BrowserWindow({ show: false, webPreferences: { javascript: false } });
  const tmpDir = path.join(dataDir(), 'tmp'); fs.mkdirSync(tmpDir, { recursive: true });
  const tmp = path.join(tmpDir, 'export-' + Date.now() + '.html');
  fs.writeFileSync(tmp, html);
  try {
    await w.loadFile(tmp);
    await new Promise(res => setTimeout(res, 800));
    return await w.webContents.printToPDF({ printBackground: true, pageSize: 'Letter' });
  } finally { w.destroy(); try { fs.unlinkSync(tmp); } catch (_) {} }
}

// ---------- Nest: entries go to Nest's inbox folder (see renderer/js/nest.js) ----------
const nestInboxDir = () => process.env.NEST_INBOX || path.join(os.homedir(), 'NestInbox');
let nestSeq = 0;
function nestDrop(text) {
  if (isEncrypted() && !dataKey) throw new Error('locked');
  text = String(text || '');
  if (!text.startsWith('[') || Buffer.byteLength(text) > 1000000) throw new Error('Not a Nest file');
  const d = nestInboxDir();
  fs.mkdirSync(d, { recursive: true });
  const t = new Date(), p2 = (n) => String(n).padStart(2, '0');
  const name = `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}-${p2(t.getHours())}${p2(t.getMinutes())}${p2(t.getSeconds())}-journal-${String(Date.now() % 1000).padStart(3, '0')}${String(++nestSeq % 1000).padStart(3, '0')}.json`;
  // write next to it first, then rename, so Nest never reads half a file
  const tmp = path.join(d, '.' + name + '.tmp');
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, path.join(d, name));
  return name;
}

// ---------- links from Nest: myjournal://open?entry=<id>, myjournal://new ----------
let pendingLink = null;
const linkFrom = (argv) => (argv || []).find(a => /^myjournal:\/\/(open|new)\b/i.test(String(a))) || null;
function gotLink(u) {
  if (!u) return;
  pendingLink = String(u).slice(0, 300);
  showWindow();
  send('app:open-link', true);
}

// ---------- start ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => { const u = linkFrom(argv); if (u) gotLink(u); else showWindow(); });
  pendingLink = linkFrom(process.argv);
  app.whenReady().then(() => {
    protocol.handle('journal', (req) => {
      const u = new URL(req.url);
      const name = path.basename(decodeURIComponent(u.pathname));
      if (u.hostname !== 'images' || !fs.existsSync(path.join(mediaDir(), name))) return new Response('not found', { status: 404 });
      try {
        const ext = name.split('.').pop().toLowerCase();
        return new Response(readMedia(name), { headers: { 'Content-Type': MIME[ext] || 'application/octet-stream' } });
      } catch (_) { return new Response('locked', { status: 403 }); }
    });
    session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'media' || perm === 'notifications'));
    fs.mkdirSync(mediaDir(), { recursive: true });
    registerIpc();
    try { if (app.isPackaged) app.setAsDefaultProtocolClient('myjournal'); } catch (_) {}
    drive.init(safeStorage);
    ai.init(safeStorage);
    createWindow();
    try { createTray(); } catch (_) {}
    setInterval(checkReminders, 20 * 1000);
    setTimeout(autoBackupIfDue, 60 * 1000);
    inboxWatch();
    setInterval(autoBackupIfDue, 60 * 60 * 1000);
    powerMonitor.on('lock-screen', lockNow);
    powerMonitor.on('suspend', lockNow);
    if (process.env.JOURNAL_SELFTEST) require('./selftest')({ app, win, dataDir, renderPdf });
  });
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => { if (quitting || process.platform !== 'win32' || prefs().closeToTray === false) app.quit(); });
}
