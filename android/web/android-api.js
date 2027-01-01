/* My Journal for Android: the same window.api the PC app has, built on the phone's WebView
   plus a small Java helper (window.AndroidBridge) for files, web requests, secrets,
   reminders, printing and Google sign-in. Needs js/libs.js (Claude SDK, scrypt, zip) first. */
(function () {
  'use strict';
  const B = window.AndroidBridge;
  const L = window.JournalLibs;
  const P = window.JournalPrompts;
  window.MEDIA_BASE = 'https://app.local/media/';

  // ---------- bytes ----------
  const te = new TextEncoder(), td = new TextDecoder();
  function toB64(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function fromB64(b64) {
    if (b64 == null) return null;
    const s = atob(b64); const u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }
  const u8 = (x) => x instanceof Uint8Array ? x : (typeof x === 'string' ? te.encode(x) : new Uint8Array(x));
  const concat = (...arrs) => { const n = arrs.reduce((a, b) => a + b.length, 0); const o = new Uint8Array(n); let p = 0; for (const a of arrs) { o.set(a, p); p += a.length; } return o; };
  const hex = (u) => Array.from(u, b => b.toString(16).padStart(2, '0')).join('');
  const unhex = (h) => new Uint8Array((h.match(/../g) || []).map(x => parseInt(x, 16)));
  const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : hex(rand(16)));

  // ---------- vault (same format as the PC app: "JENC1" + iv + tag + body, AES-256-GCM) ----------
  const MAGIC = te.encode('JENC1');
  const isSealed = (b) => b && b.length > 33 && MAGIC.every((v, i) => b[i] === v);
  const aesKey = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function seal(key, plain) {
    const iv = rand(12);
    const out = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(key), u8(plain)));
    const body = out.subarray(0, out.length - 16), tag = out.subarray(out.length - 16);
    return concat(MAGIC, iv, tag, body);
  }
  async function open(key, buf) {
    buf = u8(buf);
    if (!isSealed(buf)) throw new Error('not encrypted');
    const iv = buf.subarray(5, 17), tag = buf.subarray(17, 33), body = buf.subarray(33);
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await aesKey(key), concat(body, tag)));
  }
  const kdf = (secret, saltHex) => L.scryptAsync(String(secret).normalize('NFKC'), unhex(saltHex), { N: 1 << 15, r: 8, p: 1, dkLen: 32 });
  async function wrap(secret, dataKey) { const salt = hex(rand(16)); return { salt, box: toB64(await seal(await kdf(secret, salt), dataKey)) }; }
  async function unwrap(secret, w) { try { return await open(await kdf(secret, w.salt), fromB64(w.box)); } catch (_) { return null; } }
  function newRecoveryKey() {
    const abc = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', bytes = rand(20); let s = '';
    for (let i = 0; i < 20; i++) { s += abc[bytes[i] % abc.length]; if (i % 4 === 3 && i < 19) s += '-'; }
    return s;
  }
  const normRecovery = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/(.{4})(?=.)/g, '$1-');

  // ---------- files (app-private storage on the phone) ----------
  const readFile = (n) => fromB64(B.readFile(n));
  const writeFile = (n, bytes) => B.writeFile(n, toB64(u8(bytes)));
  const readJSON = (n, d = null) => { try { const b = readFile(n); return b ? JSON.parse(td.decode(b)) : d; } catch (_) { return d; } };
  const writeJSON = (n, o) => writeFile(n, JSON.stringify(o));
  const PUBLIC_KEYS = ['theme', 'accent', 'uiFont', 'titleFont', 'entryFont', 'entrySize', 'paper', 'reminders', 'closeToTray', 'startWithWindows', 'backup', 'autoLockMinutes'];

  let state = null, dataKey = null;
  const lockInfo = () => readJSON('lock.json', null);
  const isEncrypted = () => !!(lockInfo() && lockInfo().enabled);
  const prefs = () => (state && state.settings) || readJSON('prefs.json', {}) || {};
  function setKey(k) { dataKey = k; B.setKey(k ? toB64(k) : ''); }

  async function readJournal(name) {
    const buf = readFile(name);
    if (!buf) return null;
    if (isSealed(buf)) { if (!dataKey) throw new Error('locked'); return JSON.parse(td.decode(await open(dataKey, buf))); }
    return JSON.parse(td.decode(buf));
  }
  async function loadState() {
    if (!B.exists('journal.json')) { state = null; return null; }
    try { state = await readJournal('journal.json'); }
    catch (e) { if (e.message === 'locked') throw e; try { state = await readJournal('journal.json.bak'); } catch (_) { state = null; } }
    return state;
  }
  async function saveState(next) {
    state = next;
    const plain = te.encode(JSON.stringify(state));
    writeFile('journal.json', dataKey ? await seal(dataKey, plain) : plain);
    const pub = {};
    for (const k of PUBLIC_KEYS) if (state.settings && state.settings[k] !== undefined) pub[k] = state.settings[k];
    writeJSON('prefs.json', pub);
    B.setReminders(JSON.stringify(pub.reminders || []));
    return true;
  }

  // media
  const listMedia = () => JSON.parse(B.listMedia());
  const readMediaRaw = (n) => fromB64(B.readMedia(n));
  const writeMediaRaw = (n, b) => B.writeMedia(n, toB64(u8(b)));
  async function writeMedia(name, bytes) { writeMediaRaw(name, dataKey ? await seal(dataKey, bytes) : u8(bytes)); }

  async function storeImage(bytes, ext) {
    bytes = u8(bytes);
    let outExt = String(ext || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
    if (outExt === 'jpeg') outExt = 'jpg';
    let out = bytes;
    try {
      const bmp = await createImageBitmap(new Blob([bytes]));
      if (bmp.width > 2000 || bytes.length > 3 * 1024 * 1024) {
        const w = Math.min(2000, bmp.width), h = Math.round(bmp.height * w / bmp.width);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(bmp, 0, 0, w, h);
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
        out = new Uint8Array(await blob.arrayBuffer()); outExt = 'jpg';
      }
    } catch (_) {}
    if (!['png', 'jpg', 'gif', 'webp', 'bmp'].includes(outExt)) outExt = 'png';
    const name = uuid() + '.' + outExt;
    await writeMedia(name, out);
    return name;
  }

  async function reencryptAll(oldKey, newKey) {
    for (const f of listMedia()) {
      let buf = readMediaRaw(f);
      if (!buf) continue;
      if (isSealed(buf)) buf = await open(oldKey, buf);
      writeMediaRaw(f, newKey ? await seal(newKey, buf) : buf);
    }
    setKey(newKey);
    if (state) await saveState(state);
    B.deleteFile('journal.json.bak');
  }

  // ---------- pick files ----------
  function pickFiles(accept, multi) {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = accept; inp.multiple = !!multi; inp.style.display = 'none';
      let done = false;
      const finish = (files) => { if (done) return; done = true; inp.remove(); resolve(files); };
      inp.addEventListener('change', () => finish(Array.from(inp.files || [])));
      inp.addEventListener('cancel', () => finish([]));
      document.body.appendChild(inp);
      inp.click();
    });
  }

  // ---------- web requests (through Java, so no browser limits get in the way) ----------
  const pending = new Map();
  let reqId = 0;
  window.__httpDone = (id) => {
    const p = pending.get(id); if (!p) return;
    pending.delete(id);
    const r = JSON.parse(B.httpResult(id));
    if (r.error) { p.reject(new TypeError('Network error: ' + r.error)); return; }
    const body = (r.status === 204 || r.status === 304) ? null : fromB64(r.body || '');
    const headers = new Headers();
    for (const [k, v] of Object.entries(r.headers || {})) { try { headers.append(k, v); } catch (_) {} }
    p.resolve(new Response(body, { status: r.status, statusText: r.statusText || '', headers }));
  };
  async function bfetch(input, init) {
    init = init || {};
    let url = typeof input === 'string' ? input : (input && input.url) || String(input);
    const method = (init.method || (input && input.method) || 'GET').toUpperCase();
    const headers = {};
    new Headers(init.headers || (input && input.headers) || {}).forEach((v, k) => { headers[k] = v; });
    let body = init.body;
    let bytes = null;
    if (body != null) {
      if (typeof body === 'string') bytes = te.encode(body);
      else if (body instanceof URLSearchParams) { bytes = te.encode(body.toString()); if (!headers['content-type']) headers['content-type'] = 'application/x-www-form-urlencoded;charset=UTF-8'; }
      else if (body instanceof FormData) { const r = new Response(body); headers['content-type'] = r.headers.get('content-type'); bytes = new Uint8Array(await r.arrayBuffer()); }
      else if (body instanceof Blob) bytes = new Uint8Array(await body.arrayBuffer());
      else if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) bytes = u8(body.buffer ? new Uint8Array(body.buffer, body.byteOffset, body.byteLength) : body);
      else if (body instanceof ReadableStream) bytes = new Uint8Array(await new Response(body).arrayBuffer());
      else bytes = te.encode(String(body));
    }
    const id = ++reqId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      if (init.signal) init.signal.addEventListener('abort', () => { if (pending.delete(id)) reject(new DOMException('Aborted', 'AbortError')); });
      B.http(id, method, url, JSON.stringify(headers), bytes ? toB64(bytes) : '');
    });
  }
  async function getJSON(url) { const r = await bfetch(url, { headers: { 'User-Agent': 'MyJournal/1.0' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }

  // ---------- secrets (encrypted with a key kept in the phone's secure keystore) ----------
  const secretGet = (n) => { const v = B.secretGet(n); return v ? v : null; };
  const secretPut = (n, v) => B.secretPut(n, v == null ? '' : v);

  // ---------- Google Drive (same folders and files as the PC app) ----------
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const readAuth = () => { try { return JSON.parse(secretGet('google-drive')); } catch (_) { return null; } };
  const writeAuth = (a) => secretPut('google-drive', JSON.stringify(a));
  const isSignedIn = () => { const a = readAuth(); return !!(a && a.refresh_token); };
  const b64url = (u) => toB64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  let oauthWaiter = null;
  window.__oauthDone = () => { const w = oauthWaiter; oauthWaiter = null; if (w) w(B.oauthResult()); };
  async function driveSignIn({ clientId, clientSecret }) {
    clientId = (clientId || '').trim(); clientSecret = (clientSecret || '').trim();
    if (!clientId) throw new Error('Please paste your Client ID first.');
    const verifier = b64url(rand(48));
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(verifier))));
    const stateTok = b64url(rand(16));
    const port = B.oauthListen();
    if (!port || port < 0) throw new Error('Could not start Google sign-in on this phone.');
    const redirect = 'http://127.0.0.1:' + port;
    const query = await new Promise((resolve, reject) => {
      oauthWaiter = resolve;
      const params = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
        code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent', state: stateTok });
      B.openUrl('https://accounts.google.com/o/oauth2/v2/auth?' + params.toString());
      setTimeout(() => { if (oauthWaiter === resolve) { oauthWaiter = null; reject(new Error('Sign-in timed out. Please try again.')); } }, 5 * 60 * 1000);
    });
    const u = new URLSearchParams(query || '');
    if (u.get('state') !== stateTok) throw new Error('Sign-in did not match. Please try again.');
    if (u.get('error')) throw new Error('Google said: ' + u.get('error'));
    const body = new URLSearchParams({ code: u.get('code'), client_id: clientId, client_secret: clientSecret, code_verifier: verifier, redirect_uri: redirect, grant_type: 'authorization_code' });
    const r = await bfetch('https://oauth2.googleapis.com/token', { method: 'POST', body });
    const tok = await r.json();
    if (!r.ok) throw new Error(tok.error_description || tok.error || 'Could not finish sign-in.');
    const auth = { client_id: clientId, client_secret: clientSecret, refresh_token: tok.refresh_token, access_token: tok.access_token, expires_at: Date.now() + (tok.expires_in - 60) * 1000 };
    try { const about = await (await bfetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: 'Bearer ' + tok.access_token } })).json(); auth.email = about.user && about.user.emailAddress; } catch (_) {}
    writeAuth(auth);
    return { signedIn: true, email: auth.email };
  }
  // ---------- Littlebird (work memory, through its MCP server) ----------

  const readLb = () => { try { return JSON.parse(secretGet('littlebird')); } catch (_) { return null; } };
  let lbClient = null;
  const writeLb = (a) => { secretPut('littlebird', a ? JSON.stringify(a) : ''); if (!a) lbClient = null; };
  const lb = () => lbClient || (lbClient = window.LittlebirdCore.client(bfetch, { get: async () => readLb(), set: async (a) => writeLb(a) }, B.appVersion()));
  async function lbSignIn() {
    const verifier = b64url(rand(48));
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(verifier))));
    const stateTok = b64url(rand(16));
    const port = B.oauthListen();
    if (!port || port < 0) throw new Error('Could not start Littlebird sign-in on this phone.');
    const redirect = 'http://127.0.0.1:' + port + '/';
    const meta = await window.LittlebirdCore.discover(bfetch);
    const client = await window.LittlebirdCore.register(bfetch, meta, redirect);
    const query = await new Promise((resolve, reject) => {
      oauthWaiter = resolve;
      B.openUrl(window.LittlebirdCore.authUrl(meta, client, redirect, challenge, stateTok));
      setTimeout(() => { if (oauthWaiter === resolve) { oauthWaiter = null; reject(new Error('Sign-in timed out. Please try again.')); } }, 5 * 60 * 1000);
    });
    const u = new URLSearchParams(query || '');
    if (u.get('state') !== stateTok) throw new Error('Sign-in did not match. Please try again.');
    if (u.get('error')) throw new Error('Littlebird said: ' + (u.get('error_description') || u.get('error')));
    writeLb(await window.LittlebirdCore.exchange(bfetch, meta, client, u.get('code'), verifier, redirect));
    return true;
  }

  function driveSignOut() {
    const a = readAuth();
    if (a && a.refresh_token) bfetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(a.refresh_token), { method: 'POST' }).catch(() => {});
    secretPut('google-drive', '');
    return true;
  }
  async function accessToken() {
    const a = readAuth();
    if (!a || !a.refresh_token) throw new Error('Not signed in to Google Drive.');
    if (a.access_token && a.expires_at > Date.now()) return a.access_token;
    const body = new URLSearchParams({ client_id: a.client_id, client_secret: a.client_secret || '', refresh_token: a.refresh_token, grant_type: 'refresh_token' });
    const r = await bfetch('https://oauth2.googleapis.com/token', { method: 'POST', body });
    const tok = await r.json();
    if (!r.ok) throw new Error('Google Drive sign-in expired. Please sign in again. (' + (tok.error || r.status) + ')');
    a.access_token = tok.access_token; a.expires_at = Date.now() + (tok.expires_in - 60) * 1000;
    writeAuth(a);
    return a.access_token;
  }
  async function gapi(url, opts = {}) {
    const token = await accessToken();
    const r = await bfetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + token } });
    if (!r.ok) { let msg = r.status + ''; try { const j = await r.json(); msg = (j.error && j.error.message) || msg; } catch (_) {} throw new Error('Google Drive: ' + msg); }
    return r;
  }
  async function gfolder(name, parentId) {
    const q = encodeURIComponent(`name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false` + (parentId ? ` and '${parentId}' in parents` : ''));
    const found = await (await gapi(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`)).json();
    if (found.files && found.files.length) return found.files[0].id;
    const body = { name, mimeType: 'application/vnd.google-apps.folder' };
    if (parentId) body.parents = [parentId];
    return (await (await gapi('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()).id;
  }
  async function glist(folderId, extra) {
    const out = []; let token = '';
    do {
      const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
      const r = await (await gapi(`https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=1000${extra || ''}&fields=nextPageToken,files(id,name,size,createdTime,modifiedTime)${token ? '&pageToken=' + token : ''}`)).json();
      out.push(...(r.files || [])); token = r.nextPageToken || '';
    } while (token);
    return out;
  }
  async function gdownload(id) { return new Uint8Array(await (await gapi(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`)).arrayBuffer()); }
  async function gput(folderId, name, bytes, existing, mime) {
    bytes = u8(bytes);
    if (existing && existing.id) {
      await gapi(`https://www.googleapis.com/upload/drive/v3/files/${existing.id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes });
      return existing.id;
    }
    const boundary = 'jrnl' + hex(rand(8));
    const meta = JSON.stringify({ name, parents: [folderId] });
    const body = concat(te.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${mime || 'application/octet-stream'}\r\n\r\n`), bytes, te.encode(`\r\n--${boundary}--`));
    return (await (await gapi('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body })).json()).id;
  }
  const BACKUP_FOLDER = 'My Journal Backups';
  async function listBackups() { const fid = await gfolder(BACKUP_FOLDER); return (await glist(fid, '&orderBy=createdTime%20desc')).sort((a, b) => String(b.createdTime).localeCompare(String(a.createdTime))); }
  async function backupToDrive() {
    const fid = await gfolder(BACKUP_FOLDER);
    const name = backupName();
    await gput(fid, name, makeBackupZip(), null, 'application/zip');
    const files = await listBackups();
    for (const f of files.slice(15)) await gapi(`https://www.googleapis.com/drive/v3/files/${f.id}`, { method: 'DELETE' }).catch(() => {});
    return name;
  }

  // ---------- backups ----------
  function backupName() {
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    return `MyJournal-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.zip`;
  }
  function makeBackupZip() {
    const files = {};
    for (const n of ['journal.json', 'prefs.json', 'lock.json']) { const b = readFile(n); if (b) files[n] = b; }
    for (const m of listMedia()) { const b = readMediaRaw(m); if (b) files['images/' + m] = [b, { level: 0 }]; }
    return L.zipSync(files, { level: 6, comment: 'My Journal backup ' + new Date().toISOString() + (isEncrypted() ? ' (encrypted)' : '') });
  }
  function restoreFromBytes(buf) {
    let z;
    try { z = L.unzipSync(u8(buf)); } catch (_) { throw new Error('This file is not a My Journal backup.'); }
    if (!z['journal.json']) throw new Error('This file is not a My Journal backup.');
    B.writeFile('before-restore.zip', toB64(makeBackupZip()));
    const keepBackup = prefs().backup;
    for (const [n, b] of Object.entries(z)) if (n.startsWith('images/') && !n.endsWith('/')) writeMediaRaw(n.split('/').pop(), b);
    writeFile('journal.json', z['journal.json']);
    if (z['lock.json']) writeFile('lock.json', z['lock.json']); else B.deleteFile('lock.json');
    if (z['prefs.json']) { const p = JSON.parse(td.decode(z['prefs.json'])); if (keepBackup) p.backup = keepBackup; writeJSON('prefs.json', p); }
    state = null; setKey(null);
    setTimeout(() => location.reload(), 300);
    return true;
  }
  async function autoBackupIfDue() {
    const b = prefs().backup || {};
    if (!b.auto || !state || (!isSignedIn() && !readSyn())) return;
    if (b.lastAuto && (Date.now() - new Date(b.lastAuto).getTime()) < 23 * 3600 * 1000) return;
    try { if (readSyn()) await synBackupNow(); else await backupToDrive(); } catch (e) { emit('app:toast', 'Automatic backup failed: ' + e.message); return; }
    if (state) { state.settings.backup = { ...b, lastAuto: new Date().toISOString() }; await saveState(state); emit('app:state-changed', { backup: state.settings.backup }); }
  }

  // ---------- Synology (WebDAV) ----------
  const readSyn = () => { try { return JSON.parse(secretGet('synology')); } catch (_) { return null; } };
  const synDav = () => { const c = readSyn(); if (!c) throw new Error('Connect your Synology first (Settings > Backup).'); return window.JournalDav.make(c, bfetch); };
  const syncProvider = () => ((prefs().sync || {}).provider) || (readSyn() ? 'synology' : 'google');
  async function synBackupNow() {
    const d = synDav(); const folder = await d.folder('My Journal Backups'); const name = backupName();
    await d.put(folder, name, makeBackupZip());
    const files = (await d.list(folder)).filter(f => /\.zip$/.test(f.name)).sort((a, b) => b.name.localeCompare(a.name));
    for (const f of files.slice(15)) await d.remove(f.id).catch(() => {});
    return name;
  }
  async function synList() { const d = synDav(); const folder = await d.folder('My Journal Backups'); return (await d.list(folder)).filter(f => /\.zip$/.test(f.name)).sort((a, b) => b.name.localeCompare(a.name)); }

  // ---------- sync ----------
  function syncEnv() {
    return {
      drive: syncProvider() === 'synology' ? synDav() : { folder: gfolder, list: (id) => glist(id), download: gdownload, put: (fid, n, b, ex) => gput(fid, n, b, ex) },
      getLock: () => lockInfo(),
      writeLock: (l) => writeJSON('lock.json', l),
      currentKey: () => dataKey,
      unwrap: (secret, w) => unwrap(secret, w),
      open: (key, bytes) => open(key, bytes),
      rekey: async (newKey, lock) => {
        if (!state) await loadState();
        await reencryptAll(dataKey, newKey);
        if (lock && lock.enabled) writeJSON('lock.json', lock);
        else writeJSON('lock.json', { enabled: false, updatedAt: (lock && lock.updatedAt) || new Date().toISOString() });
      },
      getState: async () => state || await loadState(),
      setState: (s) => saveState(s),
      sealJournal: async (s) => { const plain = te.encode(JSON.stringify(s)); return dataKey ? await seal(dataKey, plain) : plain; },
      listMedia: () => listMedia(),
      readMediaRaw: (n) => readMediaRaw(n),
      writeMediaRaw: (n, b) => writeMediaRaw(n, b),
      mediaNeedsReupload: () => B.exists('media-reupload'),
      clearMediaReupload: () => B.deleteFile('media-reupload'),
      progress: (t) => emit('app:sync-progress', t)
    };
  }
  const markReupload = () => writeFile('media-reupload', '1');

  // ---------- weather & place ----------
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

  // ---------- Claude ----------
  const keyName = (provider) => provider === 'chatgpt' ? 'openai-key' : provider === 'gemini' ? 'gemini-key' : 'claude-key';
  async function runClaude(task, input) {
    input = input || {};
    if (input.provider === 'chatgpt') return window.OpenAICore.run(bfetch, secretGet('openai-key'), input.openaiModel, P, task, input);
    if (input.provider === 'gemini') return window.GeminiCore.run(bfetch, secretGet('gemini-key'), input.geminiModel, P, task, input);
    const apiKey = secretGet('claude-key');
    if (!apiKey) throw new Error('Add your Claude API key in Settings > Claude first.');
    const A = L.Anthropic;
    const t = P.TASKS[task];
    const client = new A({ apiKey, dangerouslyAllowBrowser: true, fetch: bfetch });
    try {
      const resp = await client.beta.messages.create({
        model: P.MODEL,
        max_tokens: t.maxTokens,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: t.effort },
        system: P.systemFor((input || {}).persona),
        messages: [{ role: 'user', content: t.build(input || {}) }]
      });
      if (resp.stop_reason === 'refusal') return 'Claude could not help with this entry. You can keep writing, or try again later.';
      return resp.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    } catch (e) {
      if (e instanceof A.AuthenticationError) throw new Error('Claude did not accept your API key. Please check it in Settings > Claude.');
      if (e instanceof A.PermissionDeniedError) throw new Error('Your Claude account cannot use this model yet. Check billing in the Claude Console.');
      if (e instanceof A.RateLimitError) throw new Error('Claude is busy right now (or your credit ran out). Please try again in a minute.');
      if (e instanceof A.BadRequestError) throw new Error('Claude could not read this request: ' + e.message);
      if (e instanceof A.APIConnectionError) throw new Error('Could not reach Claude. Check your internet connection.');
      if (e instanceof A.APIError) throw new Error('Claude error ' + e.status + ': ' + e.message);
      throw e;
    }
  }

  // ---------- events from Java ----------
  const listeners = {};
  function emit(ch, data) { (listeners[ch] || []).forEach(fn => { try { fn(data); } catch (_) {} }); }
  window.__emit = (ch, data) => emit(ch, data);

  function lockNow() {
    if (!isEncrypted()) return;
    state = null; setKey(null);
    location.reload();
  }
  window.__onBackground = () => {
    try { if (typeof S !== 'undefined' && S.saveTimer && S.data && !S.restoring) { clearTimeout(S.saveTimer); S.saveTimer = null; window.api.save(S.data); } } catch (_) {}
  };
  window.__onForeground = (awayMs, purposeful) => {
    if (purposeful || !dataKey || !isEncrypted()) return;
    const mins = Number(prefs().autoLockMinutes) || 0;
    const limit = mins > 0 ? Math.min(mins, 5) * 60000 : 60000;
    if (awayMs >= limit && !(typeof calmHoldsLock === 'function' && calmHoldsLock())) lockNow();
  };
  window.__onBack = () => {
    if (window.__callBack && window.__callBack()) return true;
    const lb = document.querySelector('.lightbox'); if (lb) { lb.click(); return true; }
    const menu = document.querySelector('.img-menu'); if (menu) { menu.parentNode.removeChild(menu); return true; }
    const m = document.getElementById('modal'); if (m && !m.classList.contains('hidden')) { m.classList.add('hidden'); return true; }
    const sb = document.getElementById('searchBox'); if (sb && document.activeElement === sb) { sb.blur(); return true; }
    if (typeof S !== 'undefined' && S.data && S.view && S.view.name !== 'home') {
      const back = document.getElementById('backBtn');
      if (back) { back.click(); return true; }
      go({ name: 'home' }); return true;
    }
    return false;
  };

  // ---------- speech: the phone's own recognizer and voice (see Voice.java) ----------
  const voiceSubs = new Set();
  window.__voice = (type, text) => voiceSubs.forEach(f => { try { f(type, text); } catch (_) {} });
  const phoneVoice = {
    native: true,
    available() { try { return !!B.voiceAvailable(); } catch (_) { return false; } },
    listen(lang) { B.voiceListen(String(lang || '')); },
    stop() { B.voiceStop(); },
    speak(text, rate) {
      return new Promise(res => {
        const id = 'u' + Date.now() + Math.random().toString(36).slice(2, 6);
        const f = (t, x) => { if (t === 'spoken' && x === id) { voiceSubs.delete(f); res(); } };
        voiceSubs.add(f);
        B.voiceSpeak(String(text || ''), id, Number(rate) || 1);
      });
    },
    quiet() { B.voiceQuiet(); },
    on(f) { voiceSubs.add(f); return () => voiceSubs.delete(f); }
  };

  // ---------- window.api ----------
  const ensureUnlocked = () => { if (isEncrypted() && !dataKey) throw new Error('locked'); };
  window.api = {
    async calmOn(name) { B.calmOn(String(name || '')); },
    async calmOff() { B.calmOff(); },
    async load() {
      const lock = lockInfo();
      setTimeout(() => B.ready(), 2500);
      if (lock && lock.enabled && !dataKey) return { locked: true, platform: 'android', prefs: readJSON('prefs.json', {}), hint: lock.hint || '' };
      const st = await loadState();
      setTimeout(autoBackupIfDue, 60 * 1000);
      return { state: st, prefs: readJSON('prefs.json', {}), version: B.appVersion(), encrypted: isEncrypted(), platform: 'android' };
    },
    async save(next) { ensureUnlocked(); return saveState(next); },

    async unlock({ secret, recovery }) {
      const lock = lockInfo();
      if (!lock || !lock.enabled) return { ok: true };
      const key = recovery ? await unwrap(normRecovery(secret), lock.rec) : await unwrap(secret, lock.pass);
      if (!key) return { ok: false };
      setKey(key);
      return { ok: true };
    },
    async enableLock({ secret, hint }) {
      if (!secret || String(secret).length < 4) throw new Error('Please use at least 4 characters.');
      if (isEncrypted()) throw new Error('Already on.');
      const key = rand(32), recovery = newRecoveryKey();
      writeJSON('lock.json', { enabled: true, hint: hint || '', pass: await wrap(secret, key), rec: await wrap(recovery, key), updatedAt: new Date().toISOString() });
      markReupload();
      await reencryptAll(null, key);
      return { recovery };
    },
    async changeLock({ secret, hint }) {
      const lock = lockInfo();
      if (!lock || !dataKey) throw new Error('Not locked.');
      if (!secret || String(secret).length < 4) throw new Error('Please use at least 4 characters.');
      lock.pass = await wrap(secret, dataKey); lock.hint = hint || ''; lock.updatedAt = new Date().toISOString();
      writeJSON('lock.json', lock);
      return true;
    },
    async newRecovery() {
      const lock = lockInfo();
      if (!lock || !dataKey) throw new Error('Not locked.');
      const recovery = newRecoveryKey();
      lock.rec = await wrap(recovery, dataKey); lock.updatedAt = new Date().toISOString();
      writeJSON('lock.json', lock);
      return { recovery };
    },
    async disableLock() {
      if (!dataKey) return true;
      await reencryptAll(dataKey, null);
      writeJSON('lock.json', { enabled: false, updatedAt: new Date().toISOString() });
      markReupload();
      return true;
    },
    async lockNow() { lockNow(); return true; },
    async syncNow(opts) {
      if (syncProvider() === 'synology' ? !readSyn() : !isSignedIn()) throw new Error(syncProvider() === 'synology' ? 'Connect your Synology first (Settings > Backup).' : 'Sign in to Google Drive first (Settings > Backup).');
      ensureUnlocked();
      const r = await window.SyncCore.syncNow(syncEnv(), opts || {});
      return { ...r, encrypted: isEncrypted() };
    },

    async pickImages(multi) {
      const files = await pickFiles('image/*', multi !== false);
      const names = [];
      for (const f of files) names.push(await storeImage(new Uint8Array(await f.arrayBuffer()), (f.name.split('.').pop() || f.type.split('/')[1])));
      return names;
    },
    async saveImage({ data, ext }) { return storeImage(data, ext); },
    async saveAudio({ data, ext }) {
      const name = uuid() + '.' + (String(ext || 'webm').replace(/[^a-z0-9]/g, '') || 'webm');
      await writeMedia(name, u8(data));
      return name;
    },
    async exportPdf({ html, suggestedName }) { B.print(html, suggestedName || 'My Journal'); return suggestedName || 'My Journal'; },

    async chooseBackupFolder() { return null; },
    async guessDriveFolder() { return null; },
    async backupToFolder() { throw new Error('On the phone, use Save a backup file.'); },
    async saveBackupFile() {
      if (!state) await loadState();
      B.writeFile('export-backup.zip', toB64(makeBackupZip()));
      const r = await new Promise(resolve => { window.__saveDone = (ok) => { window.__saveDone = null; resolve(ok); }; B.saveFileAs('export-backup.zip', backupName(), 'application/zip'); });
      if (r === false) throw new Error('The backup file could not be saved there. Please try another place.');
      return r ? backupName() : null;
    },
    async restoreFromFile() {
      const files = await pickFiles('.zip,application/zip', false);
      if (!files.length) return null;
      return restoreFromBytes(new Uint8Array(await files[0].arrayBuffer()));
    },
    async openBackupFolder() { return null; },
    async driveStatus() { const a = readAuth(); return { signedIn: !!(a && a.refresh_token), email: a && a.email, clientId: a && a.client_id }; },
    driveSignIn: (creds) => driveSignIn(creds || {}),
    async driveSignOut() { return driveSignOut(); },
    driveBackupNow: () => backupToDrive(),
    driveList: () => listBackups(),
    async driveRestore(id) { return restoreFromBytes(await gdownload(id)); },
    async lbStatus() { return { connected: !!readLb() }; },
    lbSignIn: () => lbSignIn(),
    async lbSignOut() { writeLb(null); return true; },
    lbTools: () => lb().toolNames(),
    lbAdd: (p) => lb().add(String((p || {}).title || ''), String((p || {}).text || '')),
    async oneDriveStatus() { return { folder: null, phone: true }; },
    async synStatus() { const c = readSyn(); return c ? { connected: true, url: c.url, user: c.user, folder: c.folder } : { connected: false }; },
    async synConnect(cfg) {
      const old = readSyn();
      cfg = { url: String(cfg.url || '').trim().replace(/\/+$/, ''), user: String(cfg.user || '').trim(), pass: String(cfg.pass || ''), folder: String(cfg.folder || 'home/MyJournal').trim() };
      if (!cfg.pass && old && old.url === cfg.url && old.user === cfg.user) cfg.pass = old.pass;
      await window.JournalDav.make(cfg, bfetch).test();
      secretPut('synology', JSON.stringify(cfg)); return true;
    },
    async synForget() { secretPut('synology', ''); return true; },
    synBackupNow: () => synBackupNow(),
    synList: () => synList(),
    async synRestore(id) { return restoreFromBytes(await synDav().download(id)); },

    findPlace: (n) => findPlace(n),
    detectPlace: () => detectPlace(),
    weather: (loc) => weatherFor(loc),
    async dictate() { return false; },
    voice: phoneVoice,
    async inboxTake() { return []; }, // the inbox folder is on the PC; its entries reach the phone by sync
    async inboxDone() { return true; },
    async inboxFolder() { return null; },
    async inboxWaiting() { return 0; },
    async inboxOpen() {},

    async aiHasKey(provider) { return !!secretGet(keyName(provider)); },
    async aiSaveKey(k, provider) { secretPut(keyName(provider), String(k || '').trim()); return true; },
    aiTest: (p) => runClaude('test', p),
    aiReflect: (p) => runClaude('reflect', p),
    aiPatterns: (p) => runClaude('patterns', p),
    aiYear: (p) => runClaude('year', p),
    aiTags: (p) => runClaude('tags', p),
    aiAskPlan: (p) => runClaude('askPlan', p),
    aiAsk: (p) => runClaude('ask', p),
    aiWeek: (p) => runClaude('week', p),
    aiCall: (p) => runClaude('call', p),
    aiCallEntry: (p) => runClaude('callEntry', p),

    async shareText(t, title) { B.shareText(String(t || ''), String(title || '')); },
    async copyText(t) { B.copyText(String(t || '')); },
    async openExternal(url) { if (/^https:\/\//.test(url)) B.openUrl(url); },
    async testNotification() { B.testNotification(); },
    setBarColor(color, light) { try { B.setBarColor(String(color), !!light); } catch (_) {} },
    on(ch, fn) {
      const allowed = ['app:new-entry', 'app:toast', 'app:state-changed', 'app:sync-progress', 'app:open-link'];
      if (allowed.includes(ch)) (listeners[ch] = listeners[ch] || []).push(fn);
    }
  };
})();
