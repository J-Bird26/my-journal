// Development only: runs the phone app's web part in Electron with a pretend AndroidBridge,
// so the Android-only JavaScript can be tested without a phone. Usage:
//   SIM_OUT=/tmp/sim xvfb-run electron android/sim/main.js <www-dir>
const { app, BrowserWindow, protocol, ipcMain, net } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const http = require('http');

const www = path.resolve(process.argv[process.argv.length - 1]);
const OUT = process.env.SIM_OUT || '/tmp/sim';
const DATA = path.join(OUT, 'data');
const MEDIA = path.join(DATA, 'images');
fs.mkdirSync(MEDIA, { recursive: true });
let key = null, win = null;
const results = new Map();
const log = [];
const MIME = { html: 'text/html', js: 'application/javascript', css: 'text/css', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', svg: 'image/svg+xml', webm: 'audio/webm' };

// pretend Littlebird (OAuth + MCP)
const lbLog = [];
function littlebirdMock(req, res, body) {
  const LB = 'https://mcp.littlebird.ai';
  const json = (o, st, h) => { res.writeHead(st || 200, Object.assign({ 'content-type': 'application/json' }, h || {})); res.end(JSON.stringify(o)); };
  if (req.url.startsWith('/.well-known/oauth-protected-resource')) return json({ resource: LB + '/mcp', authorization_servers: [LB] });
  if (req.url.startsWith('/.well-known/oauth-authorization-server')) return json({ issuer: LB, authorization_endpoint: LB + '/authorize', token_endpoint: LB + '/token', registration_endpoint: LB + '/register' });
  if (req.url.startsWith('/register')) { lbLog.push('register ' + JSON.stringify(body.redirect_uris)); return json({ client_id: 'cid-test' }, 201); }
  if (req.url.startsWith('/token')) { lbLog.push('token ' + (body.raw || '').replace(/code_verifier=[^&]+/, 'code_verifier=…')); return json({ access_token: 'at-test', refresh_token: 'rt-test', expires_in: 3600, token_type: 'Bearer' }); }
  if (req.headers.authorization !== 'Bearer at-test') return json({ error: 'unauthorized' }, 401);
  if (body.id === undefined) { res.writeHead(202); return res.end(); }
  lbLog.push('mcp ' + body.method + (body.params && body.params.name ? ' ' + body.params.name + ' ' + JSON.stringify(body.params.arguments) : ''));
  let result = {};
  if (body.method === 'initialize') result = { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'pretend-littlebird', version: '1' } };
  if (body.method === 'tools/list') result = { tools: [
    { name: 'list_meetings', description: 'Find meetings', inputSchema: { type: 'object', properties: { date: { type: 'string' } } } },
    { name: 'search_context', description: 'Search your Littlebird context', inputSchema: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'number' } }, required: ['query'] } },
    { name: 'add_context', description: 'Add text to your context', inputSchema: { type: 'object', properties: { title: { type: 'string' }, content: { type: 'string' } }, required: ['content'] } }] };
  if (body.method === 'tools/call') result = { content: [{ type: 'text', text: body.params.name === 'search_context' ? 'Tuesday: lunch planned with Mom at the cafe.' : 'Saved to your context.' }] };
  res.writeHead(200, { 'content-type': 'text/event-stream', 'mcp-session-id': 'sess-1' });
  res.end('event: message\ndata: ' + JSON.stringify({ jsonrpc: '2.0', id: body.id, result }) + '\n\n');
}
let oauthQuery = null;

// pretend Claude server
let mockPort = 0, lastClaude = null;
const mock = http.createServer((req, res) => {
  let b = ''; req.on('data', d => b += d); req.on('end', () => {
    let parsed = {}; try { parsed = JSON.parse(b || '{}'); } catch (_) { parsed = { raw: b }; }
    if (/^\/(\.well-known|register|token|mcp)/.test(req.url)) return littlebirdMock(req, res, parsed);
    lastClaude = { path: req.url, headers: req.headers, body: parsed };
    res.writeHead(200, { 'content-type': 'application/json', 'request-id': 'req_test' });
    const isTags = JSON.stringify(lastClaude.body).includes('short tags');
    const bodyText = JSON.stringify(lastClaude.body);
    const isCall = bodyText.includes('voice journaling call, like');
    const isCallEntry = bodyText.includes('Turn this voice journaling call');
    const answers = (bodyText.match(/Me: /g) || []).length;
    const isWeek = bodyText.includes('short look back at my week'), isAsk = bodyText.includes('Answer my question using my own');
    const callText = isWeek ? '**Themes**\n- Coffee with Mom.\n\n**Mood** Mostly calm.' : isAsk ? 'It was after a long day at work [2].' : isCallEntry ? 'Title: Coffee with Mom\n\n## What went well today?\nI had coffee with Mom and we laughed a lot.\n\nI feel calm and grateful tonight.'
      : isCall ? (answers >= 2 ? 'Thank you for sharing all of that. Sleep well tonight. [END]' : answers === 1 ? 'That sounds lovely. What made you laugh?' : 'Hi there! How was your day today?') : null;
    if (req.url.startsWith('/v1/responses')) {
      return res.end(JSON.stringify({ id: 'resp_1', object: 'response', status: 'completed', output: [{ type: 'reasoning', summary: [] }, { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: callText || (isTags ? 'Mom, walks, Gratitude' : 'Hello from pretend ChatGPT') }] }] }));
    }
    if (req.url.startsWith('/v1beta/models/')) {
      return res.end(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: callText || (isTags ? 'Mom, coffee, Gratitude' : 'Hello from pretend Gemini') }] }, finishReason: 'STOP' }] }));
    }
    res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: callText || (isTags ? 'Family, gratitude,  Coffee time' : 'Hello from pretend Claude') }], usage: { input_tokens: 1, output_tokens: 1 } }));
  });
}).listen(0, '127.0.0.1', () => { mockPort = mock.address().port; });

function readMediaForView(name) {
  const f = path.join(MEDIA, path.basename(name));
  if (!fs.existsSync(f)) return null;
  const buf = fs.readFileSync(f);
  if (buf.subarray(0, 5).toString() === 'JENC1') {
    if (!key) return null;
    const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(5, 17)); d.setAuthTag(buf.subarray(17, 33));
    return Buffer.concat([d.update(buf.subarray(33)), d.final()]);
  }
  return buf;
}

const B = {
  readFile: (n) => { const f = path.join(DATA, path.basename(n)); return fs.existsSync(f) ? fs.readFileSync(f).toString('base64') : null; },
  writeFile: (n, d) => { const f = path.join(DATA, path.basename(n)); if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak'); fs.writeFileSync(f, Buffer.from(d, 'base64')); return true; },
  exists: (n) => fs.existsSync(path.join(DATA, path.basename(n))),
  deleteFile: (n) => { try { fs.unlinkSync(path.join(DATA, path.basename(n))); } catch (_) {} },
  listMedia: () => JSON.stringify(fs.readdirSync(MEDIA)),
  readMedia: (n) => { const f = path.join(MEDIA, path.basename(n)); return fs.existsSync(f) ? fs.readFileSync(f).toString('base64') : null; },
  writeMedia: (n, d) => { fs.writeFileSync(path.join(MEDIA, path.basename(n)), Buffer.from(d, 'base64')); return true; },
  setKey: (k) => { key = k ? Buffer.from(k, 'base64') : null; },
  secretGet: (n) => { const f = path.join(DATA, 'secret-' + n); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; },
  secretPut: (n, v) => { const f = path.join(DATA, 'secret-' + n); if (!v) { try { fs.unlinkSync(f); } catch (_) {} } else fs.writeFileSync(f, v); return true; },
  httpResult: (id) => { const r = results.get(id); results.delete(id); return r; },
  oauthListen: () => 4999, oauthResult: () => oauthQuery,
  openUrl: (u) => { log.push('openUrl ' + u.slice(0, 60));
    if (u.startsWith('https://mcp.littlebird.ai/authorize')) { const q = new URL(u).searchParams; lbLog.push('authorize resource=' + q.get('resource') + ' pkce=' + q.get('code_challenge_method'));
      oauthQuery = 'code=code-test&state=' + encodeURIComponent(q.get('state')); setTimeout(() => win.webContents.executeJavaScript('window.__oauthDone && window.__oauthDone()'), 100); } },
  setBarColor: (c, l) => { log.push('bar ' + c + ' ' + l); },
  appVersion: () => '1.1.0',
  ready: () => { log.push('ready'); },
  print: (html, name) => { log.push('print ' + name + ' ' + html.length); fs.writeFileSync(path.join(OUT, 'print.html'), html); },
  setReminders: (j) => { log.push('reminders ' + j); },
  testNotification: () => { log.push('notify'); },
  saveFileAs: (n, name, mime) => { fs.copyFileSync(path.join(DATA, path.basename(n)), path.join(OUT, name)); log.push('saved ' + name); setTimeout(() => win.webContents.executeJavaScript('window.__saveDone && window.__saveDone(true)'), 50); },
  shareText: (t, title) => { log.push('share ' + title + ' ' + t.length); fs.writeFileSync(path.join(OUT, 'shared.txt'), t); },
  copyText: (t) => { log.push('copy ' + t.length); },
  // pretend speech: each listen hears the next scripted phrase, then silence
  voiceAvailable: () => true,
  voiceListen: (lang) => { log.push('listen'); const said = speechQueue.shift();
    const send = (t, x) => setTimeout(() => win.webContents.executeJavaScript(`window.__voice && window.__voice(${JSON.stringify(t)}, ${JSON.stringify(x)})`), 60);
    if (said) { send('partial', said.split(' ').slice(0, 2).join(' ')); setTimeout(() => send('final', said), 80); } else send('error:7', ''); },
  voiceStop: () => { log.push('listenStop'); },
  voiceSpeak: (t, id) => { log.push('speak ' + t); setTimeout(() => win.webContents.executeJavaScript(`window.__voice && window.__voice('spoken', ${JSON.stringify(id)})`), 50); },
  voiceQuiet: () => { log.push('quiet'); },
  calmOn: (n) => { log.push('calmOn ' + n); },
  calmOff: () => { log.push('calmOff'); }
};
const speechQueue = [];
global.speechQueue = speechQueue;
ipcMain.on('bridge', (e, name, args) => {
  try { e.returnValue = { v: B[name](...args) }; } catch (err) { e.returnValue = { err: String(err) }; }
});
ipcMain.on('bridge-http', async (e, id, method, url, headersJson, bodyB64) => {
  let res;
  try {
    let u = url;
    if (u.startsWith('https://api.anthropic.com/')) u = 'http://127.0.0.1:' + mockPort + u.slice('https://api.anthropic.com'.length);
    if (u.startsWith('https://mcp.littlebird.ai/')) u = 'http://127.0.0.1:' + mockPort + u.slice('https://mcp.littlebird.ai'.length);
    if (u.startsWith('https://generativelanguage.googleapis.com/')) u = 'http://127.0.0.1:' + mockPort + u.slice('https://generativelanguage.googleapis.com'.length);
    if (u.startsWith('https://api.openai.com/')) u = 'http://127.0.0.1:' + mockPort + u.slice('https://api.openai.com'.length);
    const r = await fetch(u, { method: method === 'PATCH' ? 'POST' : method, headers: JSON.parse(headersJson || '{}'), body: bodyB64 ? Buffer.from(bodyB64, 'base64') : undefined });
    const headers = {}; r.headers.forEach((v, k) => { if (k !== 'content-encoding' && k !== 'content-length') headers[k] = v; });
    res = { status: r.status, statusText: r.statusText, headers, body: Buffer.from(await r.arrayBuffer()).toString('base64') };
  } catch (err) { res = { error: String(err.message) }; }
  results.set(id, JSON.stringify(res));
  win.webContents.executeJavaScript(`window.__httpDone(${id})`);
});

protocol.registerSchemesAsPrivileged([{ scheme: 'https', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
app.whenReady().then(async () => {
  protocol.handle('https', async (req) => {
    const u = new URL(req.url);
    if (u.hostname !== 'app.local') return net.fetch(req, { bypassCustomProtocolHandlers: true });
    let p = decodeURIComponent(u.pathname);
    if (p.startsWith('/media/')) {
      const d = readMediaForView(p.slice(7));
      return d ? new Response(d, { headers: { 'content-type': MIME[p.split('.').pop()] || 'application/octet-stream' } }) : new Response('nf', { status: 404 });
    }
    if (p === '/') p = '/index.html';
    const f = path.join(www, p);
    if (!f.startsWith(www) || !fs.existsSync(f)) return new Response('nf', { status: 404 });
    return new Response(fs.readFileSync(f), { headers: { 'content-type': MIME[p.split('.').pop()] || 'application/octet-stream' } });
  });
  win = new BrowserWindow({ width: 412, height: 880, show: true, webPreferences: { backgroundThrottling: false, preload: path.join(__dirname, 'preload.js'), contextIsolation: false, sandbox: false } });
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 3) errors.push(e.message); });
  await win.loadURL('https://app.local/index.html');
  require('./scenario')({ win, OUT, DATA, MEDIA, log, errors, lastClaude: () => lastClaude, lbLog, speechQueue }).then(() => app.quit(), (e) => { console.error(e); app.exit(1); });
});
