/* My Journal - settings */
'use strict';

const TABS = [
  ['look', '🎨 Look'], ['notebooks', '📚 Notebooks'], ['activities', '😊 Mood, tags & body'], ['reminders', '⏰ Reminders'],
  ['privacy', '🔒 Lock & privacy'], ['backup', '☁️ Backup'], ['place', '🌤️ Weather & place'], ['claude', '✨ AI'], ['general', '⚙️ General']
];

function renderSettings(main) {
  const tab = S.view.tab || 'look';
  const page = h(`<div class="page"><h1>⚙️ Settings</h1><p class="sub">Make My Journal yours.</p>
    <div class="settings-tabs">${TABS.map(([id, l]) => `<button data-t="${id}" class="${id === tab ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div id="tabBody"></div></div>`);
  main.appendChild(page);
  $$('.settings-tabs button').forEach(b => b.onclick = () => go({ name: 'settings', tab: b.dataset.t }));
  const body = $('#tabBody');
  ({ look: setLook, notebooks: setNotebooks, activities: setActivities, reminders: setReminders, privacy: setPrivacy, backup: setBackup, place: setPlace, claude: setClaude, general: setGeneral })[tab](body);
}

const st = () => S.data.settings;
const rerender = () => go(Object.assign({}, S.view));

// ---------- look ----------
function setLook(body) {
  const s = st();
  body.innerHTML = `<div class="card"><h3 style="margin-top:0">Theme</h3><div class="theme-swatches">${THEMES.map(t => `<div class="swatch ${s.theme === t.id ? 'on' : ''}" data-t="${t.id}">
      <div class="preview">${t.c.map(c => `<span style="background:${c}"></span>`).join('')}</div>${t.name}</div>`).join('')}</div>
    <h3>Accent color</h3><div class="row"><input type="color" id="accent" value="${s.accent || '#c9787f'}"> <button class="btn small" id="resetAccent">Use theme color</button>
      ${['#c9787f', '#d9718a', '#e0a63c', '#6f9a76', '#4f93ae', '#8c78c8', '#e3a177', '#5d6066'].map(c => `<button class="swatch-dot" data-c="${c}" style="background:${c}"></button>`).join('')}</div></div>
    <div class="card" style="margin-top:16px"><h3 style="margin-top:0">Writing font</h3><div class="font-list" id="entryFonts">${FONTS.map(f => `<div class="font-opt ${s.entryFont === f.id ? 'on' : ''}" data-f="${f.id}" style="font-family:'${f.id}'">${f.label}<small>${f.note}</small></div>`).join('')}</div>
      <h3>Title font</h3><div class="font-list" id="titleFonts">${FONTS.map(f => `<div class="font-opt ${s.titleFont === f.id ? 'on' : ''}" data-f="${f.id}" style="font-family:'${f.id}'">${f.label}<small>${f.note}</small></div>`).join('')}</div>
      <h3>App font</h3><div class="font-list" id="uiFonts">${FONTS.filter(f => !['Caveat'].includes(f.id)).map(f => `<div class="font-opt ${s.uiFont === f.id ? 'on' : ''}" data-f="${f.id}" style="font-family:'${f.id}'">${f.label}<small>${f.note}</small></div>`).join('')}</div>
      <h3>Writing size</h3><div class="row"><input type="range" id="size" min="13" max="28" value="${s.entrySize}"><span id="sizeLbl">${s.entrySize}px</span>
        <span style="font-family:var(--entry-font);font-size:var(--entry-size)">The quick brown fox jumps over the lazy dog.</span></div></div>
    <div class="card" style="margin-top:16px"><h3 style="margin-top:0">Page style</h3><div class="row" id="papers">${[['plain', 'Plain'], ['lined', 'Lined'], ['dotted', 'Dotted'], ['grid', 'Grid']].map(([id, l]) => `<button class="btn ${s.paper === id ? 'primary' : ''}" data-p="${id}">${l}</button>`).join('')}</div></div>`;
  const set = (k, v) => { s[k] = v; applyLook(s); save(); };
  $$('.swatch', body).forEach(el => el.onclick = () => { set('theme', el.dataset.t); set('accent', ''); rerender(); });
  $('#accent', body).oninput = (ev) => set('accent', ev.target.value);
  $('#resetAccent', body).onclick = () => { set('accent', ''); rerender(); };
  $$('.swatch-dot', body).forEach(b => b.onclick = () => { set('accent', b.dataset.c); rerender(); });
  const fontPick = (box, key) => $$('.font-opt', $(box, body)).forEach(el => el.onclick = () => { set(key, el.dataset.f); rerender(); });
  fontPick('#entryFonts', 'entryFont'); fontPick('#titleFonts', 'titleFont'); fontPick('#uiFonts', 'uiFont');
  $('#size', body).oninput = (ev) => { set('entrySize', Number(ev.target.value)); $('#sizeLbl', body).textContent = ev.target.value + 'px'; };
  $$('#papers button', body).forEach(b => b.onclick = () => { set('paper', b.dataset.p); rerender(); });
}

// ---------- notebooks ----------
function setNotebooks(body) {
  body.innerHTML = `<div class="card"><p class="note">Change the order, or tap Customize to change a notebook's name, cover, prompts, template and routine.</p><div id="nbRows"></div>
    <button class="btn primary" id="addNb" style="margin-top:10px">＋ New notebook</button></div>`;
  const rows = $('#nbRows', body);
  S.data.notebooks.forEach((nb, i) => {
    const cs = coverStyle(nb);
    const r = h(`<div class="reminder"><span class="dot ${cs.cls}" style="${cs.style};width:26px;height:34px;border-radius:3px 6px 6px 3px;background-size:cover"></span>
      <b style="flex:1">${nb.icon} ${esc(nb.name)}</b><button class="btn small" data-a="up" ${i === 0 ? 'disabled' : ''}>↑</button><button class="btn small" data-a="down" ${i === S.data.notebooks.length - 1 ? 'disabled' : ''}>↓</button>
      <button class="btn small" data-a="edit">🎨 Customize</button></div>`);
    r.onclick = (ev) => {
      const a = ev.target.dataset.a; if (!a) return;
      const arr = S.data.notebooks;
      if (a === 'up') [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
      if (a === 'down') [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]];
      if (a === 'edit') { editNotebook(nb.id); return; }
      save(); renderSidebar(); rerender();
    };
    rows.appendChild(r);
  });
  $('#addNb', body).onclick = () => editNotebook(null);
}

// ---------- activities ----------
function setActivities(body) {
  const acts = st().activities;
  body.innerHTML = `<div class="card"><h3 style="margin-top:0">Activities</h3><p class="note">These show on every entry so you can tap what you did. Over time, Mood & stats shows which ones go with your better days.</p>
    <div class="list-edit" id="acts"></div><button class="btn small" id="addAct" style="margin-top:8px">＋ Add activity</button></div>`;
  const box = $('#acts', body);
  acts.forEach((a, i) => {
    const r = h(`<div class="item"><input type="text" value="${esc(a.emoji)}" style="width:56px;flex:none;text-align:center" maxlength="4"><input type="text" value="${esc(a.name)}"><button class="icon-btn" title="Remove">✕</button></div>`);
    const [ei, ni] = r.querySelectorAll('input');
    ei.oninput = () => { a.emoji = ei.value; save(); };
    ni.oninput = () => { a.name = ni.value; save(); };
    r.querySelector('button').onclick = () => { acts.splice(i, 1); save(); rerender(); };
    box.appendChild(r);
  });
  $('#addAct', body).onclick = () => { acts.push({ id: uid(), emoji: '⭐', name: 'New activity' }); save(); rerender(); };
  renderTagSettings(body);
  renderSymptomSettings(body);
}

// ---------- reminders ----------
function setReminders(body) {
  const rems = st().reminders;
  body.innerHTML = `<div class="card"><h3 style="margin-top:0">Reminders</h3><p class="note">${S.platform === 'android' ? 'A gentle notification on your phone at the time you choose.' : 'A gentle Windows notification at the time you choose. My Journal keeps running quietly in the corner of your taskbar (by the clock) so reminders can pop up, even when the window is closed.'}</p>
    <div id="rems"></div><div class="row"><button class="btn primary" id="addRem">＋ Add reminder</button><button class="btn" id="testRem">🔔 Send a test notification</button></div></div>`;
  const box = $('#rems', body);
  if (!rems.length) box.appendChild(h('<p class="note">No reminders yet. Try one for your Daily Journal in the morning and your Nightly Journal before bed.</p>'));
  rems.forEach((r, i) => {
    const row = h(`<div class="reminder">
      <label class="check" style="margin:0"><input type="checkbox" ${r.enabled ? 'checked' : ''} data-k="enabled"></label>
      <input type="time" value="${r.time}" data-k="time">
      <select data-k="notebookId">${S.data.notebooks.map(n => `<option value="${n.id}" ${n.id === r.notebookId ? 'selected' : ''}>${esc(n.icon + ' ' + n.name)}</option>`).join('')}</select>
      <div class="days">${DOW.map((d, k) => `<button class="${(r.days || []).includes(k) ? 'on' : ''}" data-d="${k}" title="${d}">${d[0]}</button>`).join('')}</div>
      <input type="text" value="${esc(r.message || '')}" placeholder="Message (optional)" data-k="message" style="flex:1;min-width:160px">
      <button class="icon-btn" title="Remove">🗑️</button></div>`);
    row.querySelectorAll('[data-k]').forEach(inp => inp.onchange = () => {
      const k = inp.dataset.k;
      r[k] = inp.type === 'checkbox' ? inp.checked : inp.value;
      if (k === 'notebookId') r.label = (nbById(r.notebookId) || {}).name;
      save();
    });
    row.querySelectorAll('.days button').forEach(b => b.onclick = () => {
      const d = Number(b.dataset.d);
      r.days = (r.days || []).includes(d) ? r.days.filter(x => x !== d) : (r.days || []).concat(d);
      b.classList.toggle('on'); save();
    });
    row.querySelector('.icon-btn').onclick = () => { rems.splice(i, 1); save(); rerender(); };
    box.appendChild(row);
  });
  $('#addRem', body).onclick = () => {
    const hr = new Date().getHours();
    const nb = S.data.notebooks.find(n => /night/i.test(n.name) && hr >= 12) || S.data.notebooks.find(n => /daily/i.test(n.name)) || S.data.notebooks[0];
    rems.push({ id: uid(), enabled: true, time: /night/i.test(nb.name) ? '21:00' : '08:00', notebookId: nb.id, label: nb.name, days: [0, 1, 2, 3, 4, 5, 6], message: '' });
    save(); rerender();
  };
  $('#testRem', body).onclick = () => window.api.testNotification();
}

// ---------- privacy ----------
function setPrivacy(body) {
  const s = st();
  body.innerHTML = `<div class="card"><h3 style="margin-top:0">🔒 Password lock & encryption</h3>
    ${S.encrypted ? `<p class="ok">✓ Your journal is locked and encrypted.</p>
      <p>Your entries, photos and voice notes are scrambled on this computer and in your backups. Without your password (or recovery key), nobody can read them, not even with your Google account.</p>
      <div class="row"><button class="btn" id="chg">Change password</button><button class="btn" id="newRec">Make a new recovery key</button><button class="btn" id="lockNowBtn">🔒 Lock now</button><button class="btn danger" id="off">Turn off encryption</button></div>`
    : `<p>Protect your journal with a password or PIN. When it's on:</p>
      <ul class="steps"><li>My Journal asks for it every time it opens.</li><li>Your entries, photos and voice notes are <b>encrypted</b> (scrambled) on this computer.</li><li>Your Google Drive backups are encrypted too.</li></ul>
      <p class="note">Important: if you forget your password <b>and</b> lose your recovery key, nobody can get your entries back. Not even me.</p>
      <button class="btn primary" id="on">Turn on password lock</button>`}
    </div>
    <div class="card" style="margin-top:16px"><h3 style="margin-top:0">Auto-lock</h3><p class="note">Lock the journal after you stop using it for a while. It also locks when you close the window or lock your PC.</p>
      <select id="autoLock">${[[0, 'Never'], [5, 'After 5 minutes'], [10, 'After 10 minutes'], [30, 'After 30 minutes'], [60, 'After 1 hour']].map(([v, l]) => `<option value="${v}" ${Number(s.autoLockMinutes) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      ${S.encrypted ? '' : '<p class="note">Turn on the password lock first for this to work.</p>'}</div>`;
  $('#autoLock', body).onchange = (ev) => { s.autoLockMinutes = Number(ev.target.value); save(); resetIdle(); };
  if ($('#on', body)) $('#on', body).onclick = () => passwordDialog('Turn on password lock', async (secret, hint) => {
    await save(true);
    const r = await window.api.enableLock({ secret, hint });
    S.encrypted = true;
    showRecovery(r.recovery);
  });
  if ($('#chg', body)) $('#chg', body).onclick = () => passwordDialog('Change password', async (secret, hint) => { await window.api.changeLock({ secret, hint }); toast('Password changed'); });
  if ($('#newRec', body)) $('#newRec', body).onclick = async () => { const r = await window.api.newRecovery(); showRecovery(r.recovery); };
  if ($('#lockNowBtn', body)) $('#lockNowBtn', body).onclick = async () => { await save(true); window.api.lockNow(); };
  if ($('#off', body)) $('#off', body).onclick = async () => {
    if (await confirmBox('Turn off encryption?', 'Your journal will open without a password, and new backups will not be encrypted.', 'Turn off', true)) {
      await save(true); await window.api.disableLock(); S.encrypted = false; toast('Password lock is off'); rerender();
    }
  };
}

function passwordDialog(title, fn) {
  modal(`<h2>${esc(title)}</h2>
    <label class="field">Password or PIN (at least 4 characters)<input type="password" id="p1" autocomplete="new-password"></label>
    <label class="field">Type it again<input type="password" id="p2" autocomplete="new-password"></label>
    <label class="field">Hint (optional, shown on the lock screen)<input type="text" id="hint" placeholder="Something only you would understand"></label>
    <p class="lock-error" id="pErr"></p>
    <div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="pOk">Save</button></div>`, {
    onOpen: (card, close) => {
      $('#p1', card).focus();
      $('#pOk', card).onclick = (ev) => {
        const a = $('#p1', card).value, b = $('#p2', card).value;
        if (a.length < 4) { $('#pErr', card).textContent = 'Please use at least 4 characters.'; return; }
        if (a !== b) { $('#pErr', card).textContent = 'The two don\'t match. Please try again.'; return; }
        busy(ev.currentTarget, async () => { await fn(a, $('#hint', card).value.trim()); close(); });
      };
    }
  });
}

function showRecovery(key) {
  modal(`<h2>🗝️ Your recovery key</h2><p>If you ever forget your password, this key is the <b>only</b> way back into your journal. Write it down on paper and keep it somewhere safe.</p>
    <div class="card" style="font-family:Consolas,monospace;font-size:22px;text-align:center;letter-spacing:2px;user-select:all">${esc(key)}</div>
    <label class="check"><input type="checkbox" id="wrote"> I wrote it down</label>
    <div class="modal-actions"><button class="btn" id="copyKey">Copy</button><button class="btn primary" id="doneKey" disabled>Done</button></div>`, {
    onOpen: (card, close) => {
      $('#wrote', card).onchange = (ev) => { $('#doneKey', card).disabled = !ev.target.checked; };
      $('#copyKey', card).onclick = () => { navigator.clipboard.writeText(key); toast('Copied'); };
      $('#doneKey', card).onclick = () => { close(); rerender(); };
      $('#modal').onclick = null;
    }
  });
}

// ---------- backup ----------
async function setBackup(body) {
  const s = st();
  const b = s.backup;
  const android = S.platform === 'android';
  const ds = await window.api.driveStatus().catch(() => ({ signedIn: false }));
  const syn = await window.api.synStatus().catch(() => ({ connected: false }));
  const od = await window.api.oneDriveStatus().catch(() => ({ folder: null }));
  const sync = s.sync;
  let prov = sync.provider || (syn.connected ? 'synology' : ds.signedIn ? 'google' : (EDITION === 'personal' ? 'synology' : 'google'));
  if (prov === 'onedrive' && android) prov = 'google';
  const ready = prov === 'synology' ? syn.connected : prov === 'onedrive' ? !!od.folder : ds.signedIn;
  const where = { synology: 'your Synology', onedrive: 'your OneDrive', google: 'your Google Drive' }[prov];
  body.innerHTML = `<div class="card"><h3 style="margin-top:0">🔄 Sync with your ${prov === 'onedrive' ? 'other PCs' : android ? 'PC' : 'phone'}</h3>
    <p>Keep My Journal the same on ${prov === 'onedrive' ? 'all your PCs' : 'your PC and your phone'}. Entries, notebooks and photos go both ways through ${where}.</p>
    <div class="row">Sync and back up through <div class="seg" id="provSeg"><button data-prov="synology" class="${prov === 'synology' ? 'on' : ''}">Synology</button><button data-prov="google" class="${prov === 'google' ? 'on' : ''}">Google Drive</button>${android ? '' : `<button data-prov="onedrive" class="${prov === 'onedrive' ? 'on' : ''}">OneDrive</button>`}</div></div>
    ${android ? '<p class="note">OneDrive works on Windows PCs only. On the phone, use Synology or Google Drive.</p>' : ''}
    ${ready ? `<label class="check"><input type="checkbox" id="syncOn" ${sync.enabled ? 'checked' : ''}> Keep this ${android ? 'phone' : 'PC'} in sync (every 10 minutes and after you write)</label>
      <div class="row"><button class="btn primary" id="syncBtn">🔄 Sync now</button><span class="note" id="syncLine">${sync.lastAt ? 'Last synced: ' + new Date(sync.lastAt).toLocaleString() : 'Not synced yet.'}</span></div>
      <p class="note">Use the same ${{ synology: 'Synology address, user and folder', onedrive: 'OneDrive account (on each PC)', google: 'Google account' }[prov]} on both devices. ${S.encrypted ? '🔒 Synced copies are encrypted with your password.' : ''}</p>`
    : `<p class="note">First ${{ synology: 'connect your Synology', onedrive: 'sign in to OneDrive in Windows', google: 'sign in to Google' }[prov]} below. Then turn on sync here, and do the same on your ${android ? 'PC' : 'phone'}.</p>`}
  </div>
  ${prov === 'synology' ? `<div class="card" style="margin-top:16px"><h3 style="margin-top:0">🗄️ Your Synology</h3><div id="synBox"></div></div>` : ''}
  ${prov === 'onedrive' ? `<div class="card" style="margin-top:16px"><h3 style="margin-top:0">☁️ Your OneDrive</h3>
    ${od.folder ? `<p class="ok">✓ Found OneDrive at <b>${esc(od.folder)}</b>.</p>
      <p class="note">Sync keeps a <b>My Journal</b> folder there, and OneDrive copies it to your other PCs signed in to the same Microsoft account. ${b.folder === od.folder ? 'Daily backups also go to OneDrive.' : ''}</p>
      ${b.folder === od.folder ? '' : '<button class="btn primary" id="odBackup">Back up to OneDrive every day too</button>'}`
    : `<p>OneDrive isn't set up on this PC yet. Click the OneDrive cloud by the clock (or search the Start menu for <b>OneDrive</b>) and sign in with your Microsoft account. Then come back here.</p>`}
    <p class="note">OneDrive works on Windows PCs only, so it can't sync with a phone. For a phone, use Synology or Google Drive.</p></div>` : ''}
  ${prov === 'google' || !android ? `<div class="card" style="margin-top:16px"><h3 style="margin-top:0">${prov === 'google' ? '☁️ Back up to Google Drive' : '💾 Extra backup to a folder on this PC'}</h3>
    ${android ? '' : prov !== 'google' ? `<p class="note">Optional: also save a backup to a folder on this PC, for example your Synology Drive or Google Drive folder.</p>
    <div class="row"><button class="btn" id="chooseFolder">📁 Choose folder</button></div>
    <p id="folderLine" class="note" style="margin-top:10px">${b.folder ? `Backing up to: <b>${esc(b.folder)}\\My Journal Backups</b>` : 'No backup folder chosen.'}</p>
    ${b.folder ? '<div class="row"><button class="btn" id="backupNow">⬆️ Back up now</button><button class="btn" id="openFolder">📂 Open backup folder</button></div>' : ''}` : `<p>There are two ways. <b>Way 1 is the easiest</b> for backups; <b>Way 2</b> is needed if you also want to sync with your phone.</p>
    <h3>Way 1: Google Drive for desktop (easiest)</h3>
    <ol class="steps"><li>Install Google's free <a href="#" data-link="https://www.google.com/drive/download/">Google Drive for desktop</a> app and sign in with your Google account.</li>
      <li>It adds a <b>Google Drive</b> folder to your PC (usually <code class="k">G:\\My Drive</code>).</li>
      <li>Tap <b>Find my Google Drive</b> below. My Journal saves a backup there, and Google copies it to your Drive online.</li></ol>
    <div class="row"><button class="btn primary" id="findDrive">🔎 Find my Google Drive</button><button class="btn" id="chooseFolder">📁 Choose a folder myself</button></div>
    <p id="folderLine" class="note" style="margin-top:10px">${b.folder ? `Backing up to: <b>${esc(b.folder)}\\My Journal Backups</b>` : 'No backup folder chosen yet.'}</p>
    ${b.folder ? '<div class="row"><button class="btn" id="backupNow">⬆️ Back up now</button><button class="btn" id="openFolder">📂 Open backup folder</button></div>' : ''}
    <h3>Way 2: Sign in to Google from My Journal</h3>`}
    ${prov === 'google' ? '<div id="driveBox"><p class="note">Checking…</p></div>' : ''}
  </div>` : ''}
  <div class="card" style="margin-top:16px"><h3 style="margin-top:0">Automatic backups</h3>
    <label class="check"><input type="checkbox" id="autoB" ${b.auto ? 'checked' : ''}> Back up automatically once a day to ${syn.connected ? 'your Synology' : ds.signedIn ? 'Google Drive' : 'your backup folder'}${android || (!syn.connected && !ds.signedIn) ? '' : ' (and your backup folder, if you chose one)'}, keeping the 15 newest</label>
    <p class="note">${b.lastAuto ? 'Last automatic backup: ' + new Date(b.lastAuto).toLocaleString() : 'No automatic backup yet.'}</p>
    <p class="note">${S.encrypted ? '🔒 Your backups are encrypted with your password.' : 'Tip: turn on the password lock (Lock & privacy) to encrypt your backups too.'}</p></div>
  <div class="card" style="margin-top:16px"><h3 style="margin-top:0">💾 Backup file</h3><p class="note">Save a backup file of your whole journal to this ${android ? 'phone (for example to Downloads)' : 'PC (it suggests your Downloads folder)'}, or bring your journal back from one. When you restore, your current journal is kept as a safety copy first.</p>
    <div class="row"><button class="btn primary" id="saveFile">💾 Save a backup file</button><button class="btn" id="restoreFile">📥 Restore from a backup file</button></div></div>`;
  $$('[data-link]', body).forEach(a => a.onclick = (ev) => { ev.preventDefault(); window.api.openExternal(a.dataset.link); });
  if ($('#odBackup', body)) $('#odBackup', body).onclick = () => { b.folder = od.folder; save(true).then(rerender); toast('Daily backups will go to OneDrive too'); };
  $$('[data-prov]', body).forEach(x => x.onclick = () => { if (sync.provider === x.dataset.prov) return; sync.provider = x.dataset.prov; sync.enabled = false; save(true).then(rerender); });
  if ($('#syncOn', body)) $('#syncOn', body).onchange = (ev) => { sync.enabled = ev.target.checked; sync.provider = prov; save(); if (sync.enabled) syncNow(true); };
  if ($('#syncBtn', body)) $('#syncBtn', body).onclick = (ev) => busy(ev.currentTarget, async () => { sync.provider = prov; await save(true); await syncNow(true); });
  $('#autoB', body).onchange = (ev) => { b.auto = ev.target.checked; save(); };
  const setFolder = (f) => { if (!f) return; b.folder = f; save(true).then(rerender); toast('Backup folder set'); };
  if ($('#findDrive', body)) $('#findDrive', body).onclick = async () => {
    const f = await window.api.guessDriveFolder();
    if (f) setFolder(f);
    else modal(`<h2>Google Drive not found</h2><p>I couldn't find a Google Drive folder on this PC. Install <b>Google Drive for desktop</b>, sign in, and then try again. Or tap “Choose a folder myself”.</p>
      <div class="modal-actions"><button class="btn" data-close>OK</button><button class="btn primary" id="dl">Get Google Drive for desktop</button></div>`, { onOpen: (c) => { $('#dl', c).onclick = () => window.api.openExternal('https://www.google.com/drive/download/'); } });
  };
  if ($('#chooseFolder', body)) $('#chooseFolder', body).onclick = async () => setFolder(await window.api.chooseBackupFolder(b.folder));
  if ($('#backupNow', body)) $('#backupNow', body).onclick = (ev) => busy(ev.currentTarget, async () => { await save(true); await window.api.backupToFolder(b.folder); b.lastManual = new Date().toISOString(); save(); toast('Backup saved ✓'); });
  if ($('#openFolder', body)) $('#openFolder', body).onclick = () => window.api.openBackupFolder(b.folder);
  $('#saveFile', body).onclick = (ev) => busy(ev.currentTarget, async () => { await save(true); const f = await window.api.saveBackupFile(); if (f) toast('Backup saved ✓ ' + String(f).split(/[\\/]/).pop(), 5000); });
  $('#restoreFile', body).onclick = async () => {
    if (await confirmBox('Restore from a backup?', 'This replaces your current journal with the backup. Your current journal is saved as a safety copy first. If the backup was locked, you\'ll need the password it had.', 'Choose backup file')) {
      try { await save(true); S.restoring = true; const ok = await window.api.restoreFromFile(); if (!ok) S.restoring = false; } catch (e) { S.restoring = false; toast(cleanErr(e), 6000); }
    }
  };
  if ($('#driveBox', body)) drawDriveBox($('#driveBox', body));
  if ($('#synBox', body)) drawSynBox($('#synBox', body), syn);
}

function drawSynBox(box, syn) {
  const restoreList = (files) => {
    $('#sFiles', box).innerHTML = files.length ? files.map(f => `<div class="reminder"><span style="flex:1">${esc(f.name)}</span><span class="note">${(Number(f.size || 0) / 1048576).toFixed(1)} MB</span><button class="btn small" data-id="${esc(f.id)}">Restore this</button></div>`).join('') : '<p class="note">No backups on your Synology yet.</p>';
    $$('#sFiles [data-id]', box).forEach(x => x.onclick = async () => {
      if (await confirmBox('Restore this backup?', 'This replaces your current journal with the backup. Your current journal is saved as a safety copy first.', 'Restore')) busy(x, async () => { await save(true); S.restoring = true; try { await window.api.synRestore(x.dataset.id); } catch (e) { S.restoring = false; throw e; } });
    });
  };
  box.innerHTML = `${syn.connected ? `<p class="ok">✓ Connected to ${esc(syn.url)} as ${esc(syn.user)}, folder <b>${esc(syn.folder)}</b>.</p>
      <div class="row"><button class="btn primary" id="sNow">⬆️ Back up to Synology now</button><button class="btn" id="sList">📥 Restore from Synology</button><button class="btn" id="sEdit">Change</button><button class="btn danger" id="sOut">Disconnect</button></div><div id="sFiles"></div>` : ''}
    <div id="sForm" class="${syn.connected ? 'hidden' : ''}">
      <p>My Journal talks to your Synology with <b>WebDAV</b>, a free Synology package. If you already set up Nest, use the same address, user name and password. <button class="btn small" id="sHelp">Show me how</button></p>
      <label class="field">Synology address<input type="text" id="sUrl" value="${esc(syn.url || '')}" placeholder="https://yourname.example.com:8443  or  http://192.168.1.20:5005"></label>
      <label class="field">Synology user name<input type="text" id="sUser" value="${esc(syn.user || '')}" autocomplete="off"></label>
      <label class="field">Password<input type="password" id="sPass" autocomplete="new-password" placeholder="${syn.connected ? '(unchanged)' : ''}"></label>
      <label class="field">Folder on the Synology<input type="text" id="sFolder" value="${esc(syn.folder || 'home/MyJournal')}"></label>
      <p class="note">“home/MyJournal” keeps everything in a MyJournal folder inside your own home folder, separate from Nest. Use the same address, user and folder on your PC and your phone.</p>
      <button class="btn primary" id="sGo">Connect and test</button></div>`;
  $('#sHelp', box).onclick = synHelp;
  if ($('#sEdit', box)) $('#sEdit', box).onclick = () => $('#sForm', box).classList.toggle('hidden');
  if ($('#sOut', box)) $('#sOut', box).onclick = async () => { await window.api.synForget(); st().sync.enabled = false; save(); rerender(); };
  if ($('#sNow', box)) $('#sNow', box).onclick = (ev) => busy(ev.currentTarget, async () => { await save(true); await window.api.synBackupNow(); toast('Backed up to your Synology ✓'); });
  if ($('#sList', box)) $('#sList', box).onclick = (ev) => busy(ev.currentTarget, async () => restoreList(await window.api.synList()));
  $('#sGo', box).onclick = (ev) => busy(ev.currentTarget, async () => {
    await window.api.synConnect({ url: $('#sUrl', box).value, user: $('#sUser', box).value, pass: $('#sPass', box).value, folder: $('#sFolder', box).value });
    st().sync.provider = 'synology'; await save(true);
    toast('Connected to your Synology ✓'); rerender();
  });
}
function synHelp() {
  modal(`<h2>Connect to your Synology</h2>
    <p><b>If Nest already syncs with your Synology</b>, just type the same address, user name and password here. Nothing else to set up.</p>
    <p>Otherwise, someone with admin access to the Synology does this once:</p>
    <ol class="steps">
      <li>In DSM, open <b>Package Center</b>, install <b>WebDAV Server</b>, open it and tick <b>Enable HTTP</b> (port 5005) and <b>Enable HTTPS</b> (port 5006).</li>
      <li>Turn on <b>User Home</b>: Control Panel → User & Group → Advanced → <b>Enable user home service</b>. Then “home/MyJournal” is your own private folder.</li>
      <li>At home you can use the local address, like <b>http://192.168.1.20:5005</b>. Away from home you need an https address (your own domain or Tailscale). QuickConnect can't carry WebDAV.</li>
    </ol>
    <p class="note">Your Synology password is kept protected on this device only. Turn on the password lock to also encrypt everything My Journal stores on the Synology.</p>
    <div class="modal-actions"><button class="btn primary" data-close>Got it</button></div>`, { wide: true });
}

async function drawDriveBox(box) {
  const ds = await window.api.driveStatus().catch(() => ({ signedIn: false }));
  if (ds.signedIn) {
    box.innerHTML = `<p class="ok">✓ Signed in${ds.email ? ' as ' + esc(ds.email) : ''}. Backups go to the “My Journal Backups” folder in your Google Drive.</p>
      <div class="row"><button class="btn primary" id="dNow">⬆️ Back up to Google Drive now</button><button class="btn" id="dList">📥 Restore from Google Drive</button><button class="btn danger" id="dOut">Sign out</button></div><div id="dFiles"></div>`;
    $('#dNow', box).onclick = (ev) => busy(ev.currentTarget, async () => { await save(true); await window.api.driveBackupNow(); toast('Backed up to Google Drive ✓'); });
    $('#dOut', box).onclick = async () => { await window.api.driveSignOut(); st().sync.enabled = false; save(); rerender(); };
    $('#dList', box).onclick = (ev) => busy(ev.currentTarget, async () => {
      const files = await window.api.driveList();
      $('#dFiles', box).innerHTML = files.length ? files.map(f => `<div class="reminder"><span style="flex:1">${esc(f.name)}</span><span class="note">${(Number(f.size || 0) / 1048576).toFixed(1)} MB</span><button class="btn small" data-id="${f.id}">Restore this</button></div>`).join('') : '<p class="note">No backups in Google Drive yet.</p>';
      $$('#dFiles [data-id]', box).forEach(b => b.onclick = async () => {
        if (await confirmBox('Restore this backup?', 'This replaces your current journal with the backup. Your current journal is saved as a safety copy first.', 'Restore')) {
          busy(b, async () => { await save(true); S.restoring = true; try { await window.api.driveRestore(b.dataset.id); } catch (e) { S.restoring = false; throw e; } });
        }
      });
    });
  } else {
    box.innerHTML = `<p>This backs up straight to Google Drive without installing anything else. Google needs a one-time setup first (about 10 minutes, free). Tap “Show me the steps”, then paste the two codes here.</p>
      <label class="field">Client ID<input type="text" id="cid" placeholder="looks like 1234-abc.apps.googleusercontent.com"></label>
      <label class="field">Client secret<input type="password" id="csec" placeholder="looks like GOCSPX-…"></label>
      <div class="row"><button class="btn primary" id="dIn">Sign in with Google</button><button class="btn" id="dHelp">Show me the steps</button></div>`;
    $('#dHelp', box).onclick = driveHelp;
    $('#dIn', box).onclick = (ev) => busy(ev.currentTarget, async () => {
      toast('Your web browser will open. Sign in there, then come back here.', 6000);
      await window.api.driveSignIn({ clientId: $('#cid', box).value, clientSecret: $('#csec', box).value });
      toast('Signed in to Google Drive ✓'); rerender();
    });
  }
}

function driveHelp() {
  modal(`<h2>Set up Google sign-in (one time)</h2>
    <ol class="steps">
      <li>Open the <a href="#" data-link="https://console.cloud.google.com/projectcreate">Google Cloud Console</a> and sign in with your Google account. Name the project <b>My Journal</b> and tap <b>Create</b>.</li>
      <li>Open <a href="#" data-link="https://console.cloud.google.com/apis/library/drive.googleapis.com">Google Drive API</a> and tap <b>Enable</b>.</li>
      <li>Open <a href="#" data-link="https://console.cloud.google.com/auth/branding">Google Auth Platform</a>, tap <b>Get started</b>. App name: <b>My Journal</b>, your email for support, Audience: <b>External</b>, then your email again. Tap <b>Create</b>.</li>
      <li>Go to <b>Audience</b>, and under <b>Test users</b> add your own Gmail address.</li>
      <li>Go to <a href="#" data-link="https://console.cloud.google.com/auth/clients">Clients</a> and tap <b>Create client</b>. Application type: <b>Desktop app</b>. Name: <b>My Journal</b>. Tap <b>Create</b>.</li>
      <li>Copy the <b>Client ID</b> and <b>Client secret</b> into My Journal and tap <b>Sign in with Google</b>.</li>
      <li>Google may say the app “hasn't been verified”. That's normal because you made it yourself: tap <b>Continue</b>.</li>
    </ol>
    <p class="note">My Journal only asks for permission to see the files it creates, not the rest of your Drive.</p>
    <div class="modal-actions"><button class="btn primary" data-close>Got it</button></div>`, { wide: true, onOpen: (c) => $$('[data-link]', c).forEach(a => a.onclick = (ev) => { ev.preventDefault(); window.api.openExternal(a.dataset.link); }) });
}

// ---------- place & weather ----------
function setPlace(body) {
  const s = st();
  body.innerHTML = `<div class="card"><h3 style="margin-top:0">🌤️ Weather & place</h3>
    <p>New entries can save the weather and your town automatically, so you'll remember the sunny days and the rainy ones.</p>
    <p>Your town: <b>${s.location ? esc(s.location.name) : 'not set'}</b></p>
    <div class="row"><input type="text" id="town" placeholder="Type your town, e.g. Chicago" style="min-width:260px"><button class="btn primary" id="findTown">Search</button><button class="btn" id="detect">📍 Find me automatically</button></div>
    <div id="townRes" style="margin-top:10px"></div>
    <label class="check"><input type="checkbox" id="autoW" ${s.autoWeather ? 'checked' : ''}> Add weather and place to new entries automatically</label>
    <div class="row">Temperature in <button class="btn small ${s.tempUnit !== 'C' ? 'primary' : ''}" data-u="F">°F</button><button class="btn small ${s.tempUnit === 'C' ? 'primary' : ''}" data-u="C">°C</button></div>
    <p class="note">Weather comes from Open-Meteo, a free weather service. Only your town's map position is sent, never your entries.</p>
    ${s.location ? '<button class="btn small danger" id="clearTown">Remove my town</button>' : ''}</div>`;
  const choose = (p) => { s.location = p; save(); toast('Town set to ' + p.name); rerender(); };
  $('#findTown', body).onclick = (ev) => busy(ev.currentTarget, async () => {
    const res = await window.api.findPlace($('#town', body).value.trim());
    const box = $('#townRes', body);
    box.innerHTML = res.length ? '' : '<p class="note">No places found. Try a different spelling.</p>';
    res.forEach(p => { const b = h(`<button class="btn small" style="margin:3px">📍 ${esc(p.name)}</button>`); b.onclick = () => choose(p); box.appendChild(b); });
  });
  $('#town', body).onkeydown = (ev) => { if (ev.key === 'Enter') $('#findTown', body).click(); };
  $('#detect', body).onclick = (ev) => busy(ev.currentTarget, async () => choose(await window.api.detectPlace()));
  $('#autoW', body).onchange = (ev) => { s.autoWeather = ev.target.checked; save(); };
  $$('[data-u]', body).forEach(b => b.onclick = () => { s.tempUnit = b.dataset.u; save(); rerender(); });
  if ($('#clearTown', body)) $('#clearTown', body).onclick = () => { s.location = null; save(); rerender(); };
}

// ---------- AI (Claude, ChatGPT or Gemini) ----------
const AI_HELP = {
  claude: { keyLabel: 'Claude API key', placeholder: 'starts with sk-ant-…', cost: 'This uses your own Claude API key. A Claude app subscription doesn\'t cover apps like this one, so the API has its own small pay-as-you-go bill. A reflection usually costs about one or two cents.',
    steps: `<li>Open the <a href="#" data-link="https://platform.claude.com/">Claude Console</a> and sign up or log in. (This is separate from the Claude app, but you can use the same email.)</li>
      <li>Go to <b>Billing</b> and add a small amount of credit, for example $5. That lasts a long time for journaling.</li>
      <li>Go to <a href="#" data-link="https://platform.claude.com/settings/keys">API keys</a> and tap <b>Create key</b>. Name it <b>My Journal</b>.</li>
      <li>Copy the key (it starts with <code class="k">sk-ant-</code>), paste it here and tap <b>Save key</b>.</li>` },
  chatgpt: { keyLabel: 'OpenAI API key', placeholder: 'starts with sk-…', cost: 'This uses your own OpenAI API key. A ChatGPT Plus subscription doesn\'t cover apps like this one, so the API has its own small pay-as-you-go bill. A reflection usually costs a few cents or less.',
    steps: `<li>Open the <a href="#" data-link="https://platform.openai.com/">OpenAI platform</a> and sign up or log in. (This is separate from the ChatGPT app, but you can use the same account.)</li>
      <li>Go to <b>Billing</b> and add a small amount of credit, for example $5.</li>
      <li>Go to <a href="#" data-link="https://platform.openai.com/api-keys">API keys</a> and tap <b>Create new secret key</b>. Name it <b>My Journal</b>.</li>
      <li>Copy the key (it starts with <code class="k">sk-</code>), paste it here and tap <b>Save key</b>.</li>` },
  gemini: { keyLabel: 'Gemini API key', placeholder: 'starts with AIza… or AQ.…', cost: 'This uses your own Gemini API key from Google AI Studio. A Gemini app subscription doesn\'t cover apps like this one. The key has a free limit, and once you turn on billing for it you pay for what you use, usually a few cents or less for a reflection.',
    privacy: '<b>Free or paid matters for a journal.</b> With a free key, Google may use what you send to improve its products, and people may read it. With billing turned on for the key, Google says it doesn\'t.',
    steps: `<li>Open <a href="#" data-link="https://aistudio.google.com/api-keys">Google AI Studio → API keys</a> and sign in with your Google account.</li>
      <li>Tap <b>Create API key</b>. If it asks for a project, let it make one. Name it <b>My Journal</b>.</li>
      <li>Recommended for a journal: tap <b>Set up billing</b> next to the key. With a free key, Google may use what you send to improve its products, and people may read it.</li>
      <li>Copy the key, paste it here and tap <b>Save key</b>.</li>` }
};
async function setClaude(body) {
  const prov = aiProvider(), name = aiName(), help = AI_HELP[prov];
  const has = await window.api.aiHasKey(prov);
  body.innerHTML = `<div class="card"><h3 style="margin-top:0">✨ Reflect with AI</h3>
    <p>Your AI can read an entry and ask you a thoughtful follow-up question, answer questions about your journal, look back at your week, find patterns across your entries, suggest tags and write your year-in-review letter.</p>
    <h3>Which AI?</h3>
    <div class="seg" id="aiProv">${Object.entries(AI_PROVIDERS).map(([v, l]) => `<button data-v="${v}" class="${prov === v ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${has ? `<p class="ok">✓ ${name} is connected.</p>` : `<p class="note">${name} isn't connected on this device yet. Add your key below.</p>`}
    <ul class="steps"><li>${name} only sees an entry when <b>you press a ✨ button</b>, <b>ask your journal</b> a question or start a <b>📞 Talk it out</b> call. Nothing is sent otherwise.</li><li>${help.cost}</li>${help.privacy ? `<li>${help.privacy}</li>` : ''}</ul>
    <h3>Personality</h3><p class="note">Pick how ${name} talks to you. You can change it any time.</p>
    <div class="persona-grid">${JournalPrompts.PERSONAS.map(p => `<div class="persona ${(st().aiPersona || 'gentle') === p.id ? 'on' : ''}" data-p="${p.id}"><div class="pe">${p.emoji}</div><b>${esc(p.name)}</b><span class="note">${esc(p.about)}</span></div>`).join('')}</div>
    <h3>Your ${name} key</h3>
    <label class="field">${help.keyLabel}<input type="password" id="aiKey" placeholder="${has ? '•••••••••••• (saved)' : help.placeholder}"></label>
    ${prov === 'chatgpt' ? `<label class="field">ChatGPT model (leave empty for the default, ${OpenAICoreDefault()})<input type="text" id="oaModel" value="${esc(st().openaiModel || '')}" placeholder="${OpenAICoreDefault()}"></label>` : ''}
    ${prov === 'gemini' ? `<label class="field">Gemini model (leave empty for the default, ${GeminiCore.DEFAULT_MODEL})<input type="text" id="gmModel" value="${esc(st().geminiModel || '')}" placeholder="${GeminiCore.DEFAULT_MODEL}"></label>` : ''}
    <div class="row"><button class="btn primary" id="saveKey">Save key</button>${has ? '<button class="btn" id="testKey">Test it</button><button class="btn danger" id="rmKey">Remove key</button>' : ''}<button class="btn" id="keyHelp">How do I get a key?</button></div></div>`;
  drawCallVoice(body);
  drawLittlebird(body);
  $$('#aiProv button', body).forEach(b => b.onclick = () => { st().aiProvider = b.dataset.v; save(); toast('Using ' + AI_PROVIDERS[b.dataset.v] + ' now.'); rerender(); });
  $$('.persona', body).forEach(el => el.onclick = () => { st().aiPersona = el.dataset.p; save(); $$('.persona', body).forEach(x => x.classList.toggle('on', x === el)); toast(el.querySelector('b').textContent + ' it is!'); });
  if ($('#oaModel', body)) $('#oaModel', body).onchange = (ev) => { st().openaiModel = ev.target.value.trim(); save(); };
  if ($('#gmModel', body)) $('#gmModel', body).onchange = (ev) => { st().geminiModel = ev.target.value.trim(); save(); };
  $('#saveKey', body).onclick = (ev) => busy(ev.currentTarget, async () => {
    const k = $('#aiKey', body).value.trim();
    if (!k) { toast('Paste your key first'); return; }
    await window.api.aiSaveKey(k, prov);
    const hello = await window.api.aiTest(aiP());
    toast(name + ' says: ' + hello, 6000); rerender();
  });
  if ($('#testKey', body)) $('#testKey', body).onclick = (ev) => busy(ev.currentTarget, async () => toast(name + ' says: ' + await window.api.aiTest(aiP()), 6000));
  if ($('#rmKey', body)) $('#rmKey', body).onclick = async () => { await window.api.aiSaveKey('', prov); rerender(); };
  $('#keyHelp', body).onclick = () => modal(`<h2>Get your ${name} API key</h2>
    <ol class="steps">${help.steps}</ol>
    <p class="note">Keep your key private, like a password. My Journal keeps it protected on this device only.</p>
    <div class="modal-actions"><button class="btn primary" data-close>Got it</button></div>`, { onOpen: (c) => $$('[data-link]', c).forEach(a => a.onclick = (ev) => { ev.preventDefault(); window.api.openExternal(a.dataset.link); }) });
}
function drawCallVoice(body) {
  const phone = S.platform === 'android';
  const rate = Speech.rate();
  const card = h(`<div class="card" style="margin-top:16px"><h3 style="margin-top:0">📞 Talk it out (voice calls)</h3>
    <p class="note">Start a call from Home or any notebook. Your AI asks a question out loud, you answer by talking, and when you hang up it writes the entry in your own words.
    ${phone ? 'Listening uses your phone\'s own speech recognition.' : 'On Windows you talk with Windows voice typing (Windows key + H), or you can type.'}</p>
    ${phone ? '<p class="note">To change the voice, open your phone\'s Settings and search for <b>Text-to-speech</b>.</p>' : '<label class="field">Voice<select id="cvVoice"></select></label>'}
    <label class="field">Speaking speed <span class="note" id="cvRateL">${rate.toFixed(1)}×</span><input type="range" id="cvRate" min="0.6" max="1.6" step="0.1" value="${rate}"></label>
    <label class="check"><input type="checkbox" id="cvSpk" ${Speech.speakerOn() ? 'checked' : ''}> Read questions out loud (turn off for captions only)</label>
    <div class="row"><button class="btn" id="cvTest">🔊 Hear a sample</button></div></div>`);
  body.appendChild(card);
  const fill = () => {
    const sel = $('#cvVoice', card); if (!sel) return;
    const vs = Speech.pcVoices(), cur = Speech.pickPcVoice();
    sel.innerHTML = vs.length ? vs.map(v => `<option value="${esc(v.name)}" ${cur && cur.name === v.name ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('') : '<option value="">Windows default voice</option>';
  };
  fill();
  if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = fill;
  if ($('#cvVoice', card)) $('#cvVoice', card).onchange = (ev) => localStorage.setItem('callVoice', ev.target.value);
  $('#cvRate', card).oninput = (ev) => { localStorage.setItem('callRate', ev.target.value); $('#cvRateL', card).textContent = Number(ev.target.value).toFixed(1) + '×'; };
  $('#cvSpk', card).onchange = (ev) => localStorage.setItem('callSpeaker', ev.target.checked ? 'on' : 'off');
  $('#cvTest', card).onclick = () => Speech.speak('Hi! How was your day today? Tell me about one moment that stood out.');
}

async function drawLittlebird(body) {
  const lbs = await window.api.lbStatus().catch(() => ({ connected: false }));
  const card = h(`<div class="card" style="margin-top:16px"><h3 style="margin-top:0">🐦 Littlebird</h3>
    <p>Save journal entries into your Littlebird memory with the 🐦 button on an entry. This only <b>writes</b> to Littlebird: My Journal never reads your Littlebird memory, and nothing from Littlebird goes to ${aiName()}.</p>
    ${lbs.connected ? `<p class="ok">✓ Connected to Littlebird.</p>
      <div class="row"><button class="btn" id="lbTest">Test it</button><button class="btn danger" id="lbOut">Disconnect</button></div>`
    : `<p class="note">Needs a Littlebird Plus, Power or Pro plan. Your web browser opens so you can sign in to Littlebird and allow My Journal.</p>
      <button class="btn primary" id="lbIn">Connect Littlebird</button>`}</div>`);
  const phone = S.platform === 'android';
  const folder = phone ? null : await window.api.inboxFolder().catch(() => null);
  const inb = h(`<div><h3>📥 Littlebird writing to your journal</h3>
    ${phone ? '<p class="note">Littlebird writes through the inbox folder on your PC. Its entries reach this phone when you sync.</p>'
    : `<p class="note">Littlebird can add entries by saving a <b>.md</b> or <b>.json</b> file into this folder. My Journal adds each one as an entry (marked 🐦), then moves the file to <b>processed</b>, or to <b>failed</b> with a note saying why. It works while My Journal is open or running by the clock. My Journal still never reads or searches Littlebird itself.</p>
      <p><code class="k">${esc(folder || '')}</code></p>
      <div class="row"><button class="btn" id="inbOpen">📂 Open the folder</button><button class="btn" id="inbNow">📥 Check now</button><button class="btn" id="inbHow">File format</button></div>`}
    <label class="field">Notebook for entries that don't name one<select id="inbNb">${S.data.notebooks.map(n => `<option value="${n.id}" ${inboxNotebook('').id === n.id ? 'selected' : ''}>${esc(n.name)}</option>`).join('')}</select></label>
    <label class="check"><input type="checkbox" id="lbAi" ${st().lbInAi ? 'checked' : ''}> Let ${aiName()} read entries Littlebird wrote (for reflections, questions, recaps, patterns, tags and your year in review)</label></div>`);
  card.appendChild(inb);
  body.appendChild(card);
  $('#inbNb', card).onchange = (ev) => { st().inboxNotebook = ev.target.value; save(); };
  $('#lbAi', card).onchange = (ev) => { st().lbInAi = ev.target.checked; save(); };
  if ($('#inbOpen', card)) $('#inbOpen', card).onclick = () => window.api.inboxOpen();
  if ($('#inbNow', card)) $('#inbNow', card).onclick = (ev) => busy(ev.currentTarget, async () => {
    const n = await checkInbox();
    const left = await window.api.inboxWaiting();
    toast(n ? `Added ${plural(n, 'entry').replace('entrys', 'entries')}.` : left ? `${plural(left, 'file')} waiting. Check that each one was saved fully, or look in the failed folder.` : 'Nothing waiting in the folder.', 6000);
  });
  if ($('#inbHow', card)) $('#inbHow', card).onclick = () => modal(`<h2>Inbox file format</h2>
    <p>One file per drop, with a unique name such as <code class="k">2026-12-14-083000-morning.md</code>. Files over 1 MB are refused.</p>
    <pre class="k" style="white-space:pre-wrap">---
notebook: Daily Journal   # optional: which notebook
title: Morning notes      # optional
date: 2026-12-14          # optional, today if left out
time: 08:30               # optional, 24-hour clock
mood: 4                   # optional, 1 (awful) to 5 (great)
tags: work, family        # optional
mode: new                 # new (default) or append to that day's entry
---
The text of the entry. Headings, - bullets and **bold** work.</pre>
    <p class="note">A .json file uses the same fields, with the text in "body". It can hold one entry or a list.</p>
    <div class="modal-actions"><button class="btn primary" data-close>Got it</button></div>`, { wide: true });
  if ($('#lbIn', card)) $('#lbIn', card).onclick = (ev) => busy(ev.currentTarget, async () => { toast('Your web browser will open. Sign in to Littlebird there, then come back here.', 6000); await window.api.lbSignIn(); toast('Connected to Littlebird ✓'); rerender(); });
  if ($('#lbOut', card)) $('#lbOut', card).onclick = async () => { await window.api.lbSignOut(); rerender(); };
  if ($('#lbTest', card)) $('#lbTest', card).onclick = (ev) => busy(ev.currentTarget, async () => { const n = await window.api.lbTools(); toast('Littlebird is working ✓ (' + n.length + ' tools: ' + n.slice(0, 6).join(', ') + ')', 7000); });
}
function OpenAICoreDefault() { return (window.OpenAICore && window.OpenAICore.DEFAULT_MODEL) || 'gpt-6.2-astra'; }

// ---------- general ----------
function setGeneral(body) {
  const s = st();
  body.innerHTML = `<div class="card"><h3 style="margin-top:0">About you</h3><label class="field">Your name (for the greeting)<input type="text" id="nm" value="${esc(s.name)}"></label></div>
    <div class="card ${S.platform === 'android' ? 'hidden' : ''}" style="margin-top:16px"><h3 style="margin-top:0">Windows</h3>
      <label class="check"><input type="checkbox" id="cTray" ${s.closeToTray !== false ? 'checked' : ''}> Keep running by the clock when I close the window (needed for reminders)</label>
      <label class="check"><input type="checkbox" id="cStart" ${s.startWithWindows ? 'checked' : ''}> Start My Journal quietly when Windows starts</label></div>
    <div class="card" style="margin-top:16px"><h3 style="margin-top:0">Save as PDF</h3><p class="note">Save your whole journal, or one notebook, as a PDF to print or keep.</p>
      <button class="btn" id="pdfAll">📄 Whole journal as PDF</button></div>
    <div class="card" style="margin-top:16px" id="rbCard"><h3 style="margin-top:0">🌹 Bring in entries from Rosebud</h3><p class="note">Pick the one big Markdown (.md) file that Rosebud exports. Each entry in it becomes its own entry here, on its own date. You see what was found before anything is added.</p>
      <button class="btn" id="rbPick">📥 Choose your Rosebud file</button></div>
    <div class="card" style="margin-top:16px"><h3 style="margin-top:0">About</h3><p class="note">My Journal version ${esc(S.version || '1.0.0')}. Your journal is stored on this ${S.platform === 'android' ? 'phone' : 'PC'}${S.encrypted ? ', encrypted' : ''}.</p></div>`;
  $('#nm', body).oninput = (ev) => { s.name = ev.target.value.trim(); save(); };
  $('#cTray', body).onchange = (ev) => { s.closeToTray = ev.target.checked; save(); };
  $('#cStart', body).onchange = (ev) => { s.startWithWindows = ev.target.checked; save(); };
  $('#pdfAll', body).onclick = () => pdfRangeDialog(sortEntries(S.data.entries), 'My Journal');
  $('#rbPick', body).onclick = pickRosebudFile;
  drawNestSettings(body);
}
