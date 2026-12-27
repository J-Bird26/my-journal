// Google Drive backup: sign in with Google (desktop "loopback" flow) and keep backups
// in a "My Journal Backups" folder. Uses the drive.file permission, so the app can only
// see the files it created itself, never the rest of your Drive.
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER_NAME = 'My Journal Backups';
let safe = null;

function init(safeStorage) { safe = safeStorage; }
const tokenFile = (dir) => path.join(dir, 'google-drive.bin');

function readAuth(dir) {
  try {
    const raw = fs.readFileSync(tokenFile(dir));
    const txt = safe && safe.isEncryptionAvailable() ? safe.decryptString(raw) : raw.toString('utf8');
    return JSON.parse(txt);
  } catch (_) { return null; }
}
function writeAuth(dir, auth) {
  const txt = JSON.stringify(auth);
  const data = safe && safe.isEncryptionAvailable() ? safe.encryptString(txt) : Buffer.from(txt, 'utf8');
  fs.writeFileSync(tokenFile(dir), data);
}
function isSignedIn(dir) { const a = readAuth(dir); return !!(a && a.refresh_token); }

async function status(dir) {
  const a = readAuth(dir);
  return { signedIn: !!(a && a.refresh_token), email: a && a.email, clientId: a && a.client_id };
}

function signOut(dir) {
  const a = readAuth(dir);
  if (a && a.refresh_token) {
    fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(a.refresh_token), { method: 'POST' }).catch(() => {});
  }
  try { fs.unlinkSync(tokenFile(dir)); } catch (_) {}
  return true;
}

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function signIn(dir, { clientId, clientSecret }, openBrowser) {
  clientId = (clientId || '').trim();
  clientSecret = (clientSecret || '').trim();
  if (!clientId) throw new Error('Please paste your Client ID first.');
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const stateTok = b64url(crypto.randomBytes(16));

  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/') { res.writeHead(404); res.end(); return; }
      const page = (msg) => `<html><body style="font-family:Segoe UI,sans-serif;background:#f7f1ea;color:#4a3b3b;display:flex;align-items:center;justify-content:center;height:100vh"><div style="text-align:center"><h1>📔 My Journal</h1><p style="font-size:18px">${msg}</p></div></body></html>`;
      try {
        if (u.searchParams.get('state') !== stateTok) throw new Error('Sign-in did not match. Please try again.');
        if (u.searchParams.get('error')) throw new Error('Google said: ' + u.searchParams.get('error'));
        const code = u.searchParams.get('code');
        const port = server.address().port;
        const body = new URLSearchParams({
          code, client_id: clientId, client_secret: clientSecret, code_verifier: verifier,
          redirect_uri: `http://127.0.0.1:${port}`, grant_type: 'authorization_code'
        });
        const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body });
        const tok = await r.json();
        if (!r.ok) throw new Error(tok.error_description || tok.error || 'Could not finish sign-in.');
        const auth = { client_id: clientId, client_secret: clientSecret, refresh_token: tok.refresh_token, access_token: tok.access_token, expires_at: Date.now() + (tok.expires_in - 60) * 1000 };
        try {
          const about = await (await fetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: 'Bearer ' + tok.access_token } })).json();
          auth.email = about.user && about.user.emailAddress;
        } catch (_) {}
        writeAuth(dir, auth);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(page('You are signed in! You can close this tab and go back to My Journal.'));
        server.close();
        resolve({ signedIn: true, email: auth.email });
      } catch (e) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(page('Something went wrong: ' + String(e.message).replace(/</g, '&lt;')));
        server.close();
        reject(e);
      }
    });
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      const params = new URLSearchParams({
        client_id: clientId, redirect_uri: `http://127.0.0.1:${port}`, response_type: 'code', scope: SCOPE,
        code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent', state: stateTok
      });
      openBrowser('https://accounts.google.com/o/oauth2/v2/auth?' + params.toString());
    });
    setTimeout(() => { try { server.close(); } catch (_) {} reject(new Error('Sign-in timed out. Please try again.')); }, 5 * 60 * 1000);
  });
}

async function accessToken(dir) {
  const a = readAuth(dir);
  if (!a || !a.refresh_token) throw new Error('Not signed in to Google Drive.');
  if (a.access_token && a.expires_at > Date.now()) return a.access_token;
  const body = new URLSearchParams({ client_id: a.client_id, client_secret: a.client_secret || '', refresh_token: a.refresh_token, grant_type: 'refresh_token' });
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body });
  const tok = await r.json();
  if (!r.ok) throw new Error('Google Drive sign-in expired. Please sign in again. (' + (tok.error || r.status) + ')');
  a.access_token = tok.access_token;
  a.expires_at = Date.now() + (tok.expires_in - 60) * 1000;
  writeAuth(dir, a);
  return a.access_token;
}

async function api(dir, url, opts = {}) {
  const token = await accessToken(dir);
  const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + token } });
  if (!r.ok) {
    let msg = r.status + '';
    try { const j = await r.json(); msg = (j.error && j.error.message) || msg; } catch (_) {}
    throw new Error('Google Drive: ' + msg);
  }
  return r;
}

async function folderId(dir) {
  const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const found = await (await api(dir, `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`)).json();
  if (found.files && found.files.length) return found.files[0].id;
  const made = await (await api(dir, 'https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' })
  })).json();
  return made.id;
}

async function listBackups(dir) {
  const fid = await folderId(dir);
  const q = encodeURIComponent(`'${fid}' in parents and trashed=false`);
  const r = await (await api(dir, `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime desc&pageSize=100&fields=files(id,name,size,createdTime)`)).json();
  return r.files || [];
}

async function uploadBackup(dir, name, buffer, keep) {
  const fid = await folderId(dir);
  const start = await api(dir, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'application/zip', 'X-Upload-Content-Length': String(buffer.length) },
    body: JSON.stringify({ name, parents: [fid], mimeType: 'application/zip' })
  });
  const loc = start.headers.get('location');
  const token = await accessToken(dir);
  const up = await fetch(loc, { method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/zip' }, body: buffer });
  if (!up.ok) throw new Error('Google Drive upload failed (' + up.status + ')');
  // tidy: keep only the newest backups
  const files = await listBackups(dir);
  for (const f of files.slice(keep || 15)) {
    await api(dir, `https://www.googleapis.com/drive/v3/files/${f.id}`, { method: 'DELETE' }).catch(() => {});
  }
  return name;
}

async function download(dir, fileId) {
  const r = await api(dir, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);
  return Buffer.from(await r.arrayBuffer());
}

// ---------- helpers used by sync ----------
async function folder(dir, name, parentId) {
  const q = encodeURIComponent(`name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false` + (parentId ? ` and '${parentId}' in parents` : ''));
  const found = await (await api(dir, `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`)).json();
  if (found.files && found.files.length) return found.files[0].id;
  const body = { name, mimeType: 'application/vnd.google-apps.folder' };
  if (parentId) body.parents = [parentId];
  return (await (await api(dir, 'https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()).id;
}
async function list(dir, folderId) {
  const out = [];
  let token = '';
  do {
    const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
    const r = await (await api(dir, `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=1000&fields=nextPageToken,files(id,name,modifiedTime)${token ? '&pageToken=' + token : ''}`)).json();
    out.push(...(r.files || []));
    token = r.nextPageToken || '';
  } while (token);
  return out;
}
async function put(dir, folderId, name, bytes, existing) {
  const buf = Buffer.from(bytes);
  if (existing && existing.id) {
    await api(dir, `https://www.googleapis.com/upload/drive/v3/files/${existing.id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/octet-stream' }, body: buf });
    return existing.id;
  }
  const boundary = 'jrnl' + crypto.randomBytes(8).toString('hex');
  const meta = JSON.stringify({ name, parents: [folderId] });
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`),
    buf, Buffer.from(`\r\n--${boundary}--`)]);
  const r = await (await api(dir, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body })).json();
  return r.id;
}
function syncDrive(dir) {
  return {
    folder: (name, parent) => folder(dir, name, parent),
    list: (id) => list(dir, id),
    download: (id) => download(dir, id),
    put: (fid, name, bytes, existing) => put(dir, fid, name, bytes, existing)
  };
}

module.exports = { init, status, signIn, signOut, isSignedIn, listBackups, uploadBackup, download, syncDrive };
