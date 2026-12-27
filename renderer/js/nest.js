/* My Journal - showing entries in Nest, a separate notes app. Connected, not combined:
   My Journal stays its own app, and since 1.10.1 every copy has it, off until turned on.
   On the PC, when "Show my entries in Nest" is on, My Journal drops small .json files into Nest's inbox folder
   (%USERPROFILE%\NestInbox) with target "journal". Nest keeps a read-only copy of each entry and replaces or removes
   it when the entry changes or is deleted here. Photos, voice notes, AI reflections and symptoms are never sent.
   What Nest already has is remembered on this PC (localStorage nestSent: entry id -> fingerprint), so only changes go.
   Entries written on the phone reach Nest after they sync to the PC.
   Nest opens entries here with myjournal://open?entry=<id> and myjournal://new (PC and phone). */
'use strict';

const NEST_SENT_KEY = 'nestSent';
let nestTimer = null, nestBusy = false, nestAgain = false;

const nestCfg = () => Object.assign({ on: false, notebooks: null, part: 'full' }, (S.data && S.data.settings.nest) || {});
// every copy has it (off until turned on in Settings); every edition since 1.10.1
const nestEdition = () => true;
const nestCanSend = () => nestEdition() && S.platform !== 'android' && !!(window.api && window.api.nestDrop);
function nestSent() { try { return JSON.parse(localStorage.getItem(NEST_SENT_KEY) || '{}') || {}; } catch (_) { return {}; } }
function nestSetSent(m) { localStorage.setItem(NEST_SENT_KEY, JSON.stringify(m)); }
const nestShares = (e, cfg) => cfg.on && !!nbById(e.notebookId) && (!Array.isArray(cfg.notebooks) || cfg.notebooks.includes(e.notebookId));

function nestBody(e, part) {
  const d = document.createElement('div');
  d.innerHTML = e.html || '';
  d.querySelectorAll('img, audio, video, figure, .img-menu, .voice-note, script, style').forEach(x => x.remove());
  if (part === 'peek') {
    const t = plainText(d.innerHTML).replace(/\s+/g, ' ').trim(), p = t.slice(0, 280);
    return p ? '<p>' + esc(p) + (t.length > p.length ? '…' : '') + '</p>' : '';
  }
  return d.innerHTML;
}
function nestEntry(e, cfg) {
  const nb = nbById(e.notebookId) || {};
  const photos = ((e.html || '').match(/<img\b/gi) || []).length;
  return {
    journal: {
      id: e.id, notebook: nb.name || 'Journal', notebookIcon: nb.icon || '📔', date: e.date, time: e.time || '', title: e.title || '',
      mood: e.mood || null, tags: (e.tags || []).slice(0, 30),
      activities: (e.activities || []).map(id => { const a = activityById(id); return a ? `${a.emoji} ${a.name}` : null; }).filter(Boolean),
      words: wordCount(plainText(e.html)), photos, favorite: !!e.favorite, source: e.source || '',
      lbOk: e.source === 'littlebird' ? !!S.data.settings.lbInAi : false, part: cfg.part === 'peek' ? 'peek' : 'full'
    },
    body: nestBody(e, cfg.part)
  };
}
function nestHash(s) { let h1 = 5381, h2 = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = (h1 * 33) ^ c; h2 = (h2 * 31) ^ c; } return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36) + s.length.toString(36); }

// Send what changed since last time. Safe to call often.
async function nestPush() {
  if (!nestCanSend() || !S.data || S.restoring) return;
  if (nestBusy) { nestAgain = true; return; }
  const cfg = nestCfg(), sent = nestSent();
  if (!cfg.on && !Object.keys(sent).length) return;
  nestBusy = true;
  try {
    const at = new Date().toISOString(), ops = [], next = Object.assign({}, sent), seen = new Set();
    for (const e of S.data.entries) {
      if (!nestShares(e, cfg)) continue;
      seen.add(e.id);
      const p = nestEntry(e, cfg), fp = nestHash(JSON.stringify(p));
      if (sent[e.id] === fp) continue;
      ops.push({ target: 'journal', op: 'upsert', at, journal: p.journal, body: p.body });
      next[e.id] = fp;
    }
    for (const id of Object.keys(sent)) if (!seen.has(id)) { ops.push({ target: 'journal', op: 'delete', at, journal: { id } }); delete next[id]; }
    if (!ops.length) return;
    // Nest refuses files over 1 MB, so send in parts of about 600 KB
    const files = []; let cur = [], size = 0;
    for (const o of ops) { const n = JSON.stringify(o).length; if (cur.length && size + n > 600000) { files.push(cur); cur = []; size = 0; } cur.push(o); size += n; }
    if (cur.length) files.push(cur);
    for (const f of files) await window.api.nestDrop(JSON.stringify(f));
    nestSetSent(next);
    localStorage.setItem('nestLast', JSON.stringify({ at, n: ops.length }));
    S.nestErr = '';
  } catch (err) {
    S.nestErr = cleanErr(err);
    console.warn('nest', err);
  } finally {
    nestBusy = false;
    if (nestAgain) { nestAgain = false; nestSoon(); }
  }
}
function nestSoon(ms) { if (!nestCanSend()) return; clearTimeout(nestTimer); nestTimer = setTimeout(nestPush, ms == null ? 4000 : ms); }

// Links from Nest: myjournal://open?entry=<id> or myjournal://new
function nestOpenLink(url) {
  if (!url) return;
  if (!S.data) { S.pendingLink = String(url); return; }
  let u; try { u = new URL(url); } catch (_) { return; }
  const what = (u.hostname || u.pathname.replace(/^\/+/, '')).toLowerCase();
  if (what === 'open') {
    const e = entryById(u.searchParams.get('entry') || '');
    if (e) go({ name: 'entry', id: e.id });
    else toast('That entry isn\'t in this journal yet. Try syncing (🔄).', 5000);
  } else if (what === 'new') pickNotebookThen(newEntry);
}
async function nestTakeLink() {
  if (!S.data) return;
  if (S.pendingLink) { const u = S.pendingLink; S.pendingLink = null; nestOpenLink(u); return; }
  if (!window.api.takeLink) return;
  try { const u = await window.api.takeLink(); if (u) nestOpenLink(u); } catch (_) {}
}

// Settings → General → Nest
function drawNestSettings(body) {
  if (!nestEdition()) return;
  const s = st(), cfg = nestCfg();
  if (S.platform === 'android') {
    body.appendChild(h(`<div class="card" style="margin-top:16px"><h3 style="margin-top:0">🪺 Nest</h3>
      <p class="note">Your PC sends your entries to Nest. Entries you write on this phone show in Nest after they sync to your PC. Nest's "Open in My Journal" opens them here.</p></div>`));
    return;
  }
  const last = (() => { try { return JSON.parse(localStorage.getItem('nestLast') || 'null'); } catch (_) { return null; } })();
  const nbs = S.data.notebooks;
  const picked = (id) => !Array.isArray(cfg.notebooks) || cfg.notebooks.includes(id);
  const card = h(`<div class="card" style="margin-top:16px"><h3 style="margin-top:0">🪺 Nest</h3>
    <p class="note">Show your entries in Nest as read-only copies: on Nest's Today page, in its Library, in search, and linked to your pages. My Journal stays its own app. When you change or delete an entry here, Nest's copy changes or goes away too. Photos, voice notes, AI reflections and symptoms are never sent.</p>
    <label class="check"><input type="checkbox" id="nsOn" ${cfg.on ? 'checked' : ''}> Show my entries in Nest</label>
    <div id="nsMore" class="${cfg.on ? '' : 'hidden'}">
      <h4>Which notebooks</h4>
      <div class="nest-nbs">${nbs.map(n => `<label class="check"><input type="checkbox" data-nb="${esc(n.id)}" ${picked(n.id) ? 'checked' : ''}> ${esc(n.icon)} ${esc(n.name)}</label>`).join('')}</div>
      <h4>How much of each entry</h4>
      <div class="seg" id="nsPart"><button data-v="full" class="${cfg.part !== 'peek' ? 'on' : ''}">The whole entry</button><button data-v="peek" class="${cfg.part === 'peek' ? 'on' : ''}">Just the start</button></div>
      <p class="note">${S.nestErr ? '⚠ ' + esc(S.nestErr) : last ? `Last sent ${esc(new Date(last.at).toLocaleString())} (${plural(last.n, 'change')}).` : 'Nothing sent yet.'} Nest adds them the next time it's open and unlocked.</p>
      <div class="row"><button class="btn" id="nsAgain">Send everything again</button></div>
    </div></div>`);
  body.appendChild(card);
  const set = (patch) => { s.nest = Object.assign(nestCfg(), patch); save(); nestSoon(500); };
  $('#nsOn', card).onchange = async (ev) => {
    if (ev.target.checked) { set({ on: true }); $('#nsMore', card).classList.remove('hidden'); toast('Your entries are on their way to Nest 🪺', 4000); return; }
    const rm = await confirmBox('Stop showing entries in Nest?', 'Should the entries already in Nest be removed from Nest too? Your journal itself isn\'t touched either way.', 'Remove them from Nest');
    if (!rm) nestSetSent({});
    set({ on: false });
    $('#nsMore', card).classList.add('hidden');
    toast(rm ? 'Removing your entries from Nest.' : 'Stopped. The copies already in Nest stay there.', 4000);
  };
  $$('[data-nb]', card).forEach(c => c.onchange = () => {
    const ids = $$('[data-nb]', card).filter(x => x.checked).map(x => x.dataset.nb);
    set({ notebooks: ids.length === nbs.length ? null : ids });
  });
  $$('#nsPart button', card).forEach(b => b.onclick = () => { $$('#nsPart button', card).forEach(x => x.classList.toggle('on', x === b)); set({ part: b.dataset.v }); });
  $('#nsAgain', card).onclick = () => { nestSetSent({}); nestSoon(0); toast('Sending everything to Nest again.'); };
}
