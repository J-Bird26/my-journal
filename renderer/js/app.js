/* My Journal - start-up, lock screen, navigation */
'use strict';

const TAB_OF = { home: 'home', notebook: 'home', entry: 'home', calendar: 'calendar', insights: 'insights', memories: 'memories', onthisday: 'memories', favorites: 'memories', tags: 'memories', ask: 'memories', year: 'memories', calm: 'home', settings: 'settings' };
function go(view) {
  if (S.view && S.view.name !== view.name && S.view.name !== 'entry') S.prev = S.view;
  if (S.view && S.view.name === 'entry' && recorder && recorder.state === 'recording') recorder.stop();
  if (typeof dictation !== 'undefined' && dictation) dictation.stop();
  $$('.img-menu').forEach(m => m.parentNode && m.parentNode.removeChild(m));
  S.view = view;
  const main = $('#main');
  main.innerHTML = '';
  main.scrollTop = 0;
  const views = { home: renderHome, notebook: (m) => renderNotebook(m, view.id), entry: (m) => renderEditor(m, view.id), calendar: renderCalendar,
    insights: renderInsights, memories: renderMemories, onthisday: renderMemories, favorites: renderMemories, tags: renderMemories, ask: renderMemories, search: renderSearch, settings: renderSettings, calm: renderCalm, year: renderMemories };
  (views[view.name] || renderHome)(main);
  const tab = TAB_OF[view.name];
  $$('#mainNav button[data-view], #settingsBtn').forEach(b => b.classList.toggle('active', b.dataset.view === tab));
}

function renderMemories(main) {
  const sub = { onthisday: 'onthisday', favorites: 'favorites', tags: 'tags', ask: 'ask', year: 'year' }[S.view.name] || 'onthisday';
  const bar = h(`<div class="page" style="margin-bottom:0"><h1>Memories</h1><p class="sub">Look back on what you've written.</p>
    <div class="seg">${[['onthisday', 'On this day'], ['favorites', 'Favorites'], ['tags', 'Tags'], ['ask', 'Ask'], ['year', 'Year in review']].map(([id, l]) => `<button data-s="${id}" class="${id === sub ? 'on' : ''}">${l}</button>`).join('')}</div></div>`);
  main.appendChild(bar);
  $$('.seg button', bar).forEach(b => b.onclick = () => go({ name: b.dataset.s }));
  const inner = document.createElement('div');
  main.appendChild(inner);
  ({ onthisday: renderOnThisDay, favorites: renderFavorites, tags: renderTagsView, ask: renderAsk, year: renderYear })[sub](inner);
  if (sub !== 'year') { const t = $('h1', inner); if (t) t.style.display = 'none'; }
}

function renderSidebar() {
  $('#lockBtn').classList.toggle('hidden', !S.encrypted);
}

// ---------- idle auto-lock ----------
let idleTimer = null;
function resetIdle() {
  clearTimeout(idleTimer);
  const mins = Number((S.data && S.data.settings.autoLockMinutes) || 0);
  if (!mins || !S.encrypted) return;
  idleTimer = setTimeout(async () => { if (calmHoldsLock()) return; await save(true); window.api.lockNow(); }, mins * 60 * 1000);
}
['mousemove', 'keydown', 'mousedown', 'wheel'].forEach(ev => window.addEventListener(ev, () => { if (idleTimer) resetIdle(); }, { passive: true }));

// ---------- lock screen ----------
function showLock(hint) {
  const lock = $('#lock');
  lock.classList.remove('hidden');
  $('#app').classList.add('hidden');
  let recovery = false;
  const input = $('#pinInput');
  $('#lockHint').textContent = hint ? 'Hint: ' + hint : '';
  input.focus();
  $('#useRecovery').onclick = () => {
    recovery = !recovery;
    $('#lockMsg').textContent = recovery ? 'Type your recovery key (the code you wrote down)' : 'Enter your password or PIN to open your journal';
    input.type = recovery ? 'text' : 'password';
    input.placeholder = recovery ? 'XXXX-XXXX-XXXX-XXXX-XXXX' : 'Password or PIN';
    $('#useRecovery').textContent = recovery ? 'Use my password instead' : 'Forgot it? Use your recovery key';
    input.value = ''; input.focus();
  };
  $('#lockForm').onsubmit = async (ev) => {
    ev.preventDefault();
    $('#lockError').textContent = 'Opening…';
    const r = await window.api.unlock({ secret: input.value, recovery });
    if (!r.ok) {
      $('#lockError').textContent = recovery ? 'That recovery key is not right.' : 'That is not right. Please try again.';
      $('.lock-card').classList.remove('shake'); void $('.lock-card').offsetWidth; $('.lock-card').classList.add('shake');
      input.select();
      return;
    }
    input.value = '';
    lock.classList.add('hidden');
    $('#app').classList.remove('hidden');
    await boot(true);
    if (recovery) { toast('Welcome back! Please choose a new password now.', 6000); go({ name: 'settings', tab: 'privacy' }); setTimeout(() => $('#chg') && $('#chg').click(), 300); }
  };
}

// ---------- welcome ----------
function welcome() {
  modal(`<div style="text-align:center"><img src="icon.png" style="width:90px"><h1>Welcome to My Journal</h1>
    <p class="sub">Your private space to write, remember and reflect.</p></div>
    <label class="field">What should I call you?<input type="text" id="wName" placeholder="Your first name"></label>
    <p>You already have three notebooks: <b>🙏 Gratitude</b>, <b>☀️ Daily</b> (with a morning routine) and <b>🌙 Nightly</b> (with an evening wind-down). You can add your own any time.</p>
    <p class="note">A few things you might like to set up in Settings: your theme and fonts, reminders, a password lock, Google Drive backup, your town for weather, and AI reflections with Claude, ChatGPT or Gemini.</p>
    <div class="modal-actions"><button class="btn" id="wSettings">Open Settings</button><button class="btn primary" id="wGo">Start journaling</button></div>`, {
    onOpen: (card, close) => {
      const done = () => { S.data.settings.name = $('#wName', card).value.trim(); S.data.settings.onboarded = true; save(true); close(); };
      $('#wGo', card).onclick = () => { done(); go({ name: 'home' }); };
      $('#wSettings', card).onclick = () => { done(); go({ name: 'settings', tab: 'look' }); };
      $('#wName', card).focus();
    }
  });
}

// ---------- start ----------
async function boot(afterUnlock) {
  window.api.calmOff(); // in case the page was reloaded during a session
  const r = await window.api.load();
  applyLook(r.prefs || {});
  if (r.locked) { showLock(r.hint); return; }
  S.encrypted = !!r.encrypted;
  S.version = r.version;
  S.platform = r.platform || 'windows';
  document.body.classList.toggle('is-android', S.platform === 'android');
  S.data = migrate(r.state || defaultData());
  resetSnap();
  applyLook(S.data.settings);
  if (!r.state) await save(true);
  renderSidebar();
  go({ name: 'home' });
  resetIdle();
  if (!S.data.settings.onboarded) welcome();
  else if (S.data.settings.sync.enabled) setTimeout(() => syncNow(false), 4000);
  if (!afterUnlock) wireOnce();
  setTimeout(checkInbox, 2500);
  nestSoon(3000);
  setTimeout(nestTakeLink, 300);
}

let wired = false;
function wireOnce() {
  if (wired) return; wired = true;
  $$('[data-view]').forEach(b => b.onclick = () => go({ name: b.dataset.view }));
  $('#newBtn').onclick = () => { if (S.data) pickNotebookThen(newEntry); };
  $('#mNewBtn').onclick = () => { if (S.data) pickNotebookThen(newEntry); };
  $('#lockBtn').onclick = async () => { await save(true); window.api.lockNow(); };
  $('#syncTopBtn').onclick = () => { if (S.data) syncButton(); };
  const sb = $('#searchBox');
  let t = null;
  sb.oninput = () => { clearTimeout(t); t = setTimeout(() => { const q = sb.value.trim(); if (q) go({ name: 'search', q }); else if (S.view.name === 'search') go({ name: 'home' }); }, 250); };
  sb.onkeydown = (ev) => { if (ev.key === 'Enter') go({ name: 'search', q: sb.value.trim() }); };
  window.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey && ev.key.toLowerCase() === 'f') { ev.preventDefault(); sb.focus(); sb.select(); }
    if (ev.ctrlKey && ev.key.toLowerCase() === 'n') { ev.preventDefault(); if (S.data) pickNotebookThen(newEntry); }
    if (ev.key === 'Escape' && !$('#modal').classList.contains('hidden')) { $('#modal').classList.add('hidden'); }
  });
  window.api.on('app:inbox', () => checkInbox());
  setInterval(checkInbox, 60 * 1000);
  window.api.on('app:new-entry', (nbId) => {
    if (!S.data) return;
    const nb = nbById(nbId);
    if (nb && nb.routine && nb.routine.questions.length) startRoutine(nb.id);
    else if (nb) newEntry(nb.id); else pickNotebookThen(newEntry);
  });
  window.api.on('app:toast', (m) => toast(m, 5000));
  window.api.on('app:open-link', (u) => { if (typeof u === 'string') nestOpenLink(u); else nestTakeLink(); });
  window.api.on('app:sync-progress', (t) => { const el = $('#syncLine'); if (el) el.textContent = t; });
  setInterval(() => { if (S.data && S.data.settings.sync.enabled) syncNow(false); }, 10 * 60 * 1000);
  window.api.on('app:state-changed', (p) => { if (S.data && p.backup) S.data.settings.backup = Object.assign({}, S.data.settings.backup, p.backup); });
  window.addEventListener('beforeunload', () => { if (S.saveTimer && S.data && !S.restoring) { clearTimeout(S.saveTimer); window.api.save(S.data); } });
}

// the lock screen form needs wiring even before the journal opens
document.addEventListener('DOMContentLoaded', () => { boot(false).then(() => wireOnce()).catch(e => { document.body.innerHTML = '<pre style="padding:30px">Something went wrong starting My Journal:\n' + esc(e.stack || e) + '</pre>'; }); });

// ---------- sync with other devices ----------
let syncing = false, autoSyncTimer = null;
function scheduleAutoSync() {
  if (!S.data || !S.data.settings.sync || !S.data.settings.sync.enabled || syncing) return;
  clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => syncNow(false), 90 * 1000);
}
// the 🔄 button in the top bar
function syncButton() {
  if (S.data.settings.sync && S.data.settings.sync.enabled) { if (syncing) toast('Already syncing…'); else { toast('Syncing…'); syncNow(true); } return; }
  const other = S.platform === 'android' ? 'PC' : 'phone';
  modal(`<h2>🔄 Sync isn't set up yet</h2>
    <p>Sync keeps this ${S.platform === 'android' ? 'phone' : 'PC'} and your ${other} showing the same journal, through your Synology, Google Drive${S.platform === 'android' ? '' : ' or OneDrive'}.</p>
    <ol class="steps"><li>Open <b>Settings > Backup</b>, pick where to sync, and connect.</li>
      <li>Tick <b>Keep this ${S.platform === 'android' ? 'phone' : 'PC'} in sync</b>.</li>
      <li>Do the same on your ${other}, with the same sign-in.</li></ol>
    <p class="note">After that, this 🔄 button syncs right away. It also syncs by itself every 10 minutes and after you write.</p>
    <div class="modal-actions"><button class="btn" data-close>Not now</button><button class="btn primary" id="goSync">Set up sync</button></div>`,
  { onOpen: (c, close) => { $('#goSync', c).onclick = () => { close(); go({ name: 'settings', tab: 'backup' }); }; } });
}
async function syncNow(manual, password) {
  if (syncing || !S.data) return;
  syncing = true;
  const topBtn = $('#syncTopBtn'); if (topBtn) topBtn.classList.add('syncing');
  clearTimeout(autoSyncTimer);
  const line = $('#syncLine');
  try {
    clearTimeout(S.saveTimer); S.saveTimer = null;
    await window.api.save(S.data);
    const r = await window.api.syncNow(password ? { password } : {});
    if (r.needPassword) {
      syncing = false; $('#syncTopBtn').classList.remove('syncing');
      askSyncPassword(r);
      return;
    }
    S.encrypted = !!r.encrypted;
    if (r.state) {
      S.data = migrate(r.state);
      resetSnap();
      renderSidebar();
      if (S.view.name !== 'entry') go(Object.assign({}, S.view));
    }
    S.data.settings.sync.lastAt = r.at;
    clearTimeout(S.saveTimer); S.saveTimer = null; trackChanges();
    await window.api.save(S.data);
    nestSoon(1000);
    if (manual) toast(`Synced ✓${r.down ? ' · ' + plural(r.down, 'photo') + ' downloaded' : ''}`);
    if ($('#syncLine')) $('#syncLine').textContent = 'Last synced: ' + new Date(r.at).toLocaleString();
    renderSidebar();
  } catch (e) {
    if (manual) toast('Sync did not finish: ' + cleanErr(e), 6000);
    if (line) line.textContent = 'Sync problem: ' + cleanErr(e);
  } finally { syncing = false; const b = $('#syncTopBtn'); if (b) b.classList.remove('syncing'); }
}
function askSyncPassword(r) {
  modal(`<h2>🔒 Your synced journal is locked</h2>
    <p>Your journal on your other device is protected with a password. Type that password to sync this device with it. From then on, both devices use the same password.</p>
    ${r.hint ? `<p class="note">Hint: ${esc(r.hint)}</p>` : ''}
    <label class="field">Password from your other device<input type="password" id="sp"></label>
    <p class="lock-error">${r.wrong ? 'That password is not right. Please try again.' : ''}</p>
    <div class="modal-actions"><button class="btn" data-close>Not now</button><button class="btn primary" id="spOk">Sync</button></div>`, {
    onOpen: (card, close) => {
      $('#sp', card).focus();
      $('#spOk', card).onclick = () => { const p = $('#sp', card).value; close(); toast('Syncing…'); syncNow(true, p); };
    }
  });
}
