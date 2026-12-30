/* My Journal - writing an entry, photos, voice, weather, Claude reflections, routines */
'use strict';

async function attachWeather(entry) {
  const st = S.data.settings;
  if (!st.location) return;
  try {
    const w = await window.api.weather({ lat: st.location.lat, lon: st.location.lon, unit: st.tempUnit });
    entry.weather = w;
    entry.place = st.location.name;
    save();
  } catch (_) { /* offline: skip quietly */ }
}

function newEntry(notebookId, extra = {}) {
  const nb = nbById(notebookId) || S.data.notebooks[0];
  const e = {
    id: uid(), notebookId: nb.id, date: todayStr(), time: nowTime(), title: '', html: nb.template || '', text: '',
    mood: null, activities: [], tags: [], favorite: false, weather: null, place: null, ai: [],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...extra
  };
  e.text = plainText(e.html);
  S.data.entries.push(e);
  if (S.data.settings.autoWeather && S.data.settings.location && e.date === todayStr()) attachWeather(e).then(() => { if (S.view.name === 'entry' && S.view.id === e.id) renderWeatherRow(e); });
  save();
  go({ name: 'entry', id: e.id, fresh: true });
  return e;
}

let curEntry = null;
let recorder = null;

function renderEditor(main, id) {
  const e = entryById(id);
  if (!e) { go({ name: 'home' }); return; }
  curEntry = e;
  const nb = nbById(e.notebookId);
  const st = S.data.settings;
  const prompt = nb && nb.prompts.length ? nb.prompts[Math.floor(Math.random() * nb.prompts.length)] : '';
  const page = h(`<div class="page editor-wrap">
    <div class="editor-top">
      <button class="btn ghost" id="backBtn">← ${nb ? esc(nb.icon + ' ' + nb.name) : 'Back'}</button>
      <span class="spacer"></span>
      <span class="save-state" id="saveState">Saved</span>
      <button class="icon-btn" id="favBtn" title="Favorite">${e.favorite ? '⭐' : '☆'}</button>
      <button class="btn small hidden" id="lbBtn" title="Save this entry into your Littlebird memory">🐦 Littlebird</button>
      <button class="btn small" id="shareBtn" title="Share this entry to Discord, messages, email…">📤 Share</button>
      <button class="btn small" id="pdfBtn" title="Save this entry as a PDF">📄 PDF</button>
      <button class="btn small danger" id="delBtn" title="Delete entry">🗑️</button>
    </div>
    <div class="paper ${st.paper || 'plain'}" id="paper">
      <input class="title-edit" id="titleIn" placeholder="Give this entry a title…" value="${esc(e.title)}">
      <div class="meta-row">
        <input type="date" id="dateIn" value="${e.date}" title="Change date">
        <span>${fmtTime(e.time)}</span>
        <select id="nbIn" title="Notebook">${S.data.notebooks.map(n => `<option value="${n.id}" ${n.id === e.notebookId ? 'selected' : ''}>${esc(n.icon + ' ' + n.name)}</option>`).join('')}</select>
        <span id="weatherRow"></span>
      </div>
      <div class="row" style="margin-bottom:10px">
        <span class="note">How are you feeling?</span>
        <div class="moods" id="moods">${MOODS.map(m => `<button class="mood-btn ${e.mood === m.v ? 'on' : ''}" data-v="${m.v}" title="${m.label}">${m.e}</button>`).join('')}</div>
      </div>
      <div class="activity-row" id="actRow"></div>
      ${prompt ? `<div class="prompt-box" id="promptBox"><span>💡</span><span class="txt" id="promptTxt">${esc(prompt)}</span>
        <button class="btn small" id="shufflePrompt" title="Another prompt">🔀</button><button class="btn small" id="usePrompt">Use it</button></div>` : ''}
      <div class="toolbar" id="toolbar">
        <button data-cmd="bold" title="Bold (Ctrl+B)"><b>B</b></button>
        <button data-cmd="italic" title="Italic (Ctrl+I)"><i>I</i></button>
        <button data-cmd="underline" title="Underline (Ctrl+U)"><u>U</u></button>
        <button data-cmd="highlight" title="Highlight">🖍️</button>
        <span class="sep"></span>
        <button data-cmd="h2" title="Heading">H</button>
        <button data-cmd="insertUnorderedList" title="Bullet list">•≡</button>
        <button data-cmd="insertOrderedList" title="Numbered list">1.</button>
        <button data-cmd="checklist" title="Checklist">☑️</button>
        <button data-cmd="quote" title="Quote">❝</button>
        <span class="sep"></span>
        <button data-cmd="photo" title="Add photos">📷</button>
        <button data-cmd="record" id="recBtn" title="Record a voice note">🎙️</button>
        <button data-cmd="dictate" id="dictBtn" title="Talk and it types (dictation)">🗣️</button>
        <span class="sep"></span>
        <button data-cmd="undo" title="Undo">↶</button>
        <button data-cmd="redo" title="Redo">↷</button>
      </div>
      <div class="body-edit" id="bodyEdit" contenteditable="true" spellcheck="true" data-placeholder="${esc(prompt ? 'Start writing… or use the prompt above.' : 'Start writing…')}"></div>
      <div class="tags-row" id="tagsRow"></div>
      <div id="aiArea" style="margin-top:18px"></div>
    </div>
  </div>`);
  main.appendChild(page);
  const body = $('#bodyEdit');
  body.innerHTML = e.html || '';
  hydrateMedia(body);

  const touch = () => {
    e.html = cleanHtml(body);
    e.text = plainText(e.html);
    e.updatedAt = new Date().toISOString();
    save();
    scheduleTagSuggest(e);
  };
  body.addEventListener('input', touch);
  $('#titleIn').oninput = (ev) => { e.title = ev.target.value; e.updatedAt = new Date().toISOString(); save(); };
  $('#dateIn').onchange = (ev) => { if (ev.target.value) { e.date = ev.target.value; save(); } };
  $('#nbIn').onchange = (ev) => { e.notebookId = ev.target.value; save(); renderSidebar(); };
  $('#backBtn').onclick = () => history.length && S.prev ? go(S.prev) : go({ name: 'notebook', id: e.notebookId });
  $('#favBtn').onclick = (ev) => { e.favorite = !e.favorite; ev.target.textContent = e.favorite ? '⭐' : '☆'; save(); };
  $('#delBtn').onclick = async () => {
    if (await confirmBox('Delete this entry?', 'This entry will be removed. This cannot be undone (unless you restore a backup).', 'Delete', true)) {
      S.data.entries = S.data.entries.filter(x => x.id !== e.id);
      save(true); renderSidebar(); go({ name: 'notebook', id: e.notebookId });
    }
  };
  $('#shareBtn').onclick = () => { save(true); shareEntry(e); };
  window.api.lbStatus().then(st => { const b = $('#lbBtn'); if (!st.connected || !b) return; b.classList.remove('hidden'); if (e.lbSentAt) b.textContent = '🐦 Sent'; b.onclick = (ev) => sendToLittlebird(e, ev.currentTarget); }).catch(() => {});
  $('#pdfBtn').onclick = () => exportEntriesPdf([e], (e.title || 'Journal entry') + ' ' + e.date);
  $$('#moods .mood-btn').forEach(b => b.onclick = () => {
    const v = Number(b.dataset.v);
    e.mood = e.mood === v ? null : v;
    $$('#moods .mood-btn').forEach(x => x.classList.toggle('on', Number(x.dataset.v) === e.mood));
    save();
  });
  if (prompt) {
    $('#shufflePrompt').onclick = () => { const p = nb.prompts[Math.floor(Math.random() * nb.prompts.length)]; $('#promptTxt').textContent = p; };
    $('#usePrompt').onclick = () => {
      body.focus();
      placeCaretAtEnd(body);
      document.execCommand('insertHTML', false, `<h2>${esc($('#promptTxt').textContent)}</h2><p><br></p>`);
      if (!e.title) { e.title = $('#promptTxt').textContent.slice(0, 80); $('#titleIn').value = e.title; }
      touch();
    };
  }
  renderActivities(e);
  renderTags(e);
  renderWeatherRow(e);
  renderAi(e);
  wireToolbar(body, touch);
  wireMedia(body, touch);
  if (S.view.fresh) { if (e.html) { body.focus(); placeCaretAtEnd(body); } else $('#titleIn').focus(); }
}

function placeCaretAtEnd(el) {
  const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
  const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
}

function cleanHtml(body) {
  const c = body.cloneNode(true);
  c.querySelectorAll('img').forEach(i => { i.classList.remove('selected'); i.removeAttribute('src'); });
  c.querySelectorAll('audio').forEach(a => a.removeAttribute('src'));
  return c.innerHTML;
}
function hydrateMedia(root) {
  root.querySelectorAll('img[data-file]').forEach(i => { i.src = imgUrl(i.dataset.file); });
  root.querySelectorAll('audio[data-file]').forEach(a => { a.src = imgUrl(a.dataset.file); });
}

function wireToolbar(body, touch) {
  $$('#toolbar button').forEach(b => b.onmousedown = (ev) => ev.preventDefault());
  $$('#toolbar button').forEach(b => b.onclick = async () => {
    const cmd = b.dataset.cmd;
    body.focus();
    if (['bold', 'italic', 'underline', 'insertUnorderedList', 'insertOrderedList', 'undo', 'redo'].includes(cmd)) document.execCommand(cmd);
    else if (cmd === 'h2') document.execCommand('formatBlock', false, document.queryCommandValue('formatBlock') === 'h2' ? 'p' : 'h2');
    else if (cmd === 'quote') document.execCommand('formatBlock', false, document.queryCommandValue('formatBlock') === 'blockquote' ? 'p' : 'blockquote');
    else if (cmd === 'highlight') {
      const sel = window.getSelection();
      if (sel.rangeCount && !sel.isCollapsed) { const t = esc(sel.toString()); document.execCommand('insertHTML', false, `<mark>${t}</mark>`); }
      else toast('Select some words first, then tap the highlighter.');
    }
    else if (cmd === 'checklist') document.execCommand('insertHTML', false, '<ul class="checklist"><li>&#8203;</li></ul>');
    else if (cmd === 'photo') { const files = await window.api.pickImages(true); insertImages(body, files); }
    else if (cmd === 'record') toggleRecording(body, touch);
    else if (cmd === 'dictate') dictate(body, touch);
    touch();
  });
  // checklist click toggles done
  body.addEventListener('click', (ev) => {
    const li = ev.target.closest('ul.checklist > li');
    if (li && ev.offsetX < 26) { li.classList.toggle('done'); touch(); }
  });
  body.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey && ev.key.toLowerCase() === 'h') { ev.preventDefault(); $('[data-cmd=highlight]').click(); }
  });
}

function insertImages(body, files) {
  if (!files || !files.length) return;
  const html = files.map(f => `<img data-file="${esc(f)}" src="${imgUrl(f)}" alt="">`).join('') + '<p><br></p>';
  body.focus();
  if (!body.contains(window.getSelection().anchorNode)) placeCaretAtEnd(body);
  document.execCommand('insertHTML', false, html);
  hydrateMedia(body);
  body.dispatchEvent(new Event('input'));
}

function wireMedia(body, touch) {
  // paste: pictures are saved, other content goes in as plain text
  body.addEventListener('paste', async (ev) => {
    const items = Array.from(ev.clipboardData.items || []);
    const imgs = items.filter(i => i.type.startsWith('image/'));
    ev.preventDefault();
    if (imgs.length) {
      const names = [];
      for (const it of imgs) { const f = it.getAsFile(); names.push(await window.api.saveImage({ data: new Uint8Array(await f.arrayBuffer()), ext: f.type.split('/')[1] })); }
      insertImages(body, names);
    } else {
      const t = ev.clipboardData.getData('text/plain');
      document.execCommand('insertHTML', false, esc(t).replace(/\n/g, '<br>'));
    }
  });
  const paper = $('#paper');
  let hint = null;
  paper.addEventListener('dragover', (ev) => { ev.preventDefault(); if (!hint) { hint = h('<div class="drop-hint">Drop photos to add them 📷</div>'); paper.appendChild(hint); } });
  paper.addEventListener('dragleave', (ev) => { if (!paper.contains(ev.relatedTarget) && hint) { hint.remove(); hint = null; } });
  paper.addEventListener('drop', async (ev) => {
    ev.preventDefault(); if (hint) { hint.remove(); hint = null; }
    const files = Array.from(ev.dataTransfer.files || []).filter(f => f.type.startsWith('image/'));
    const names = [];
    for (const f of files) names.push(await window.api.saveImage({ data: new Uint8Array(await f.arrayBuffer()), ext: f.name.split('.').pop() }));
    insertImages(body, names);
  });
  // photo menu
  body.addEventListener('click', (ev) => {
    $$('.img-menu').forEach(m => m.remove());
    $$('img.selected', body).forEach(i => i.classList.remove('selected'));
    const img = ev.target.closest('img');
    if (!img) return;
    img.classList.add('selected');
    const r = img.getBoundingClientRect();
    const m = h(`<div class="img-menu card" style="position:fixed;left:${r.left + 8}px;top:${Math.max(8, r.top + 8)}px;z-index:30;padding:6px;display:flex;gap:4px">
      <button class="btn small" data-a="small">Small</button><button class="btn small" data-a="large">Large</button>
      <button class="btn small" data-a="view">🔍 View</button><button class="btn small" data-a="cover">Use as cover</button><button class="btn small danger" data-a="remove">Remove</button></div>`);
    document.body.appendChild(m);
    m.onclick = (e2) => {
      const a = e2.target.dataset.a; if (!a) return;
      if (a === 'small') img.classList.add('small');
      if (a === 'large') img.classList.remove('small');
      if (a === 'remove') img.remove();
      if (a === 'view') lightbox(img.src);
      if (a === 'cover') { const nb = nbById(curEntry.notebookId); nb.cover = { type: 'image', value: img.dataset.file }; save(); renderSidebar(); toast('Cover updated'); }
      m.remove(); touch();
    };
    const off = (e3) => { if (!m.contains(e3.target) && e3.target !== img) { m.remove(); img.classList.remove('selected'); document.removeEventListener('mousedown', off); } };
    setTimeout(() => document.addEventListener('mousedown', off), 0);
  });
  body.addEventListener('dblclick', (ev) => { const img = ev.target.closest('img'); if (img) lightbox(img.src); });
}

function lightbox(src) {
  const lb = h(`<div class="lightbox"><img src="${src}" alt=""></div>`);
  lb.onclick = () => lb.remove();
  document.body.appendChild(lb);
}

// ---------- voice ----------
async function toggleRecording(body, touch) {
  const btn = $('#recBtn');
  if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    recorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
    recorder.ondataavailable = (ev) => chunks.push(ev.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      btn.textContent = '🎙️'; btn.style.background = '';
      const blob = new Blob(chunks, { type: 'audio/webm' });
      const name = await window.api.saveAudio({ data: new Uint8Array(await blob.arrayBuffer()), ext: 'webm' });
      body.focus();
      if (!body.contains(window.getSelection().anchorNode)) placeCaretAtEnd(body);
      document.execCommand('insertHTML', false, `<div class="voice-note" contenteditable="false">🎙️ <audio controls data-file="${name}"></audio></div><p><br></p>`);
      hydrateMedia(body); touch();
      toast('Voice note saved');
    };
    recorder.start();
    btn.textContent = '⏹️'; btn.style.background = 'color-mix(in srgb, #e05a5a 25%, transparent)';
    toast('Recording… tap ⏹️ to stop');
  } catch (err) { toast('Could not use the microphone: ' + cleanErr(err), 5000); }
}

async function dictate(body, touch) {
  if (S.platform === 'android' && Speech.phone()) { phoneDictate(body, touch || (() => {})); return; }
  body.focus();
  if (!body.contains(window.getSelection().anchorNode)) placeCaretAtEnd(body);
  if (S.platform === 'android') { toast('Tap the 🎤 microphone on your keyboard and start talking.', 6000); return; }
  const ok = await window.api.dictate();
  toast(ok ? 'Start talking. Windows will type what you say. Tap the microphone in the voice bar to stop.' : 'Press Windows key + H to start voice typing.', 6000);
}

// ---------- activities, tags, weather ----------
function renderActivities(e, open) {
  const row = $('#actRow');
  const acts = S.data.settings.activities || [];
  const shown = open ? acts : acts.filter(a => e.activities.includes(a.id));
  row.innerHTML = `<div class="row" style="gap:6px;margin-bottom:12px"><span class="note">What did you do?</span>${shown.map(a =>
    `<button class="tag act ${e.activities.includes(a.id) ? 'on' : ''}" data-id="${a.id}" title="${esc(a.name)}">${a.emoji} ${esc(a.name)}</button>`).join('')}
    <button class="tag" id="actToggle">${open ? '✓ Done' : (e.activities.length ? '＋ More' : '＋ Add activities')}</button></div>`;
  $$('.act', row).forEach(b => b.onclick = () => {
    const id = b.dataset.id;
    e.activities = e.activities.includes(id) ? e.activities.filter(x => x !== id) : e.activities.concat(id);
    b.classList.toggle('on'); save();
  });
  $('#actToggle').onclick = () => renderActivities(e, !open);
}

function renderTags(e) {
  const row = $('#tagsRow');
  const all = Array.from(new Set(S.data.entries.flatMap(x => x.tags || []))).sort();
  row.innerHTML = `<span class="note">🏷️</span>${e.tags.map(t => `<span class="tag">#${esc(t)} <span class="x" data-t="${esc(t)}">✕</span></span>`).join('')}
    <input id="tagIn" list="tagList" placeholder="Add a tag and press Enter"><datalist id="tagList">${all.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
    ${tagSettings().mode === 'off' ? '' : suggestRowHtml(e)}`;
  if (tagSettings().mode !== 'off') wireSuggestRow(e);
  $$('.x', row).forEach(x => x.onclick = () => { e.tags = e.tags.filter(t => t !== x.dataset.t); e.tagsDismissed = Array.from(new Set([...(e.tagsDismissed || []), x.dataset.t])); save(); renderTags(e); });
  const inp = $('#tagIn');
  inp.onkeydown = (ev) => {
    if (ev.key === 'Enter' || ev.key === ',') {
      ev.preventDefault();
      const t = normTag(inp.value);
      if (t && !e.tags.includes(t)) { e.tags.push(t); save(); }
      renderTags(e); $('#tagIn').focus();
    }
  };
}

function renderWeatherRow(e) {
  const el = $('#weatherRow'); if (!el) return;
  if (e.weather) {
    el.innerHTML = `<span title="${esc(e.weather.label)}">${e.weather.icon} ${e.weather.temp}°${e.weather.unit} ${esc(e.weather.label)}</span>${e.place ? ` · 📍 ${esc(e.place)}` : ''}
      <button class="btn ghost small" id="wxOff" title="Remove weather">✕</button>`;
    $('#wxOff').onclick = () => { e.weather = null; e.place = null; save(); renderWeatherRow(e); };
  } else {
    el.innerHTML = `<button class="btn ghost small" id="wxAdd">🌤️ Add weather & place</button>`;
    $('#wxAdd').onclick = async () => {
      if (!S.data.settings.location) { toast('First set your town in Settings > Weather & place'); go({ name: 'settings', tab: 'place' }); return; }
      await attachWeather(e); renderWeatherRow(e);
    };
  }
}

// ---------- Claude ----------
async function renderAi(e) {
  const area = $('#aiArea'); if (!area) return;
  const items = (e.ai || []).map(a => `<div class="card ai-card"><div class="ai-head">✨ ${esc(a.by || 'Claude')}</div><div class="ai-text">${formatAi(a.text)}</div>
    ${/^Q:/m.test(a.text) ? `<button class="btn small answer-q" data-q="${esc((a.text.match(/^Q:\s*(.*)$/m) || [])[1] || '')}">✍️ Answer this</button>` : ''}</div>`).join('');
  if (!aiMaySee(e)) { area.innerHTML = `${items}<p class="note">🐦 Littlebird wrote this entry, so it isn't sent to ${aiName()}. You can change that in Settings, ✨ AI tab, under Littlebird.</p>`; return; }
  area.innerHTML = `${items}<div class="row"><button class="btn" id="reflectBtn">✨ Reflect with ${aiName()}</button><span class="note">${aiName()} reads this entry and asks you a gentle follow-up question.</span></div>`;
  $$('.answer-q', area).forEach(b => b.onclick = () => {
    const body = $('#bodyEdit'); body.focus(); placeCaretAtEnd(body);
    document.execCommand('insertHTML', false, `<h2>${esc(b.dataset.q)}</h2><p><br></p>`);
    body.dispatchEvent(new Event('input'));
  });
  $('#reflectBtn').onclick = (ev) => busy(ev.currentTarget, async () => {
    if (!(await aiHasKey())) { claudeSetupNeeded(); return; }
    if (wordCount(e.text) < 5) { toast('Write a little more first, then ask ' + aiName() + '.'); return; }
    const nb = nbById(e.notebookId);
    const text = await window.api.aiReflect(aiP({ notebook: nb ? nb.name : 'Journal', date: fmtLong(e.date), title: e.title, text: e.text.slice(0, 12000),
      mood: e.mood ? moodOf(e.mood).label : '', activities: e.activities.map(id => (activityById(id) || {}).name).filter(Boolean).join(', '), symptoms: symptomsForAi(e.date) }));
    e.ai = (e.ai || []).concat({ text, by: aiName(), at: new Date().toISOString() });
    save(); renderAi(e);
  });
}
async function sendToLittlebird(e, btn) {
  if (wordCount(e.text) < 3) { toast('Write a little more first.'); return; }
  if (e.lbSentAt && !(await confirmBox('Send it again?', 'This entry is already in Littlebird. Sending it again adds another copy with your latest changes.', 'Send again'))) return;
  busy(btn, async () => {
    const nb = nbById(e.notebookId);
    await window.api.lbAdd({ title: `Journal: ${e.title || (nb ? nb.name : 'Entry')} (${fmtLong(e.date)})`, text: `From my ${nb ? nb.name : 'journal'}, ${fmtLong(e.date)}${e.mood ? ', mood: ' + moodOf(e.mood).label : ''}.\n\n${e.text}` });
    e.lbSentAt = new Date().toISOString(); save();
    btn.textContent = '🐦 Sent'; toast('Saved to your Littlebird ✓');
  });
}
function formatAi(t) {
  return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^Q:\s*(.*)$/gm, '<p class="ai-q">💬 $1</p>').replace(/^- (.*)$/gm, '<li>$1</li>').replace(/(<li>.*<\/li>\n?)+/g, m => `<ul>${m}</ul>`).replace(/\n{2,}/g, '<br><br>').replace(/\n/g, ' ');
}
function claudeSetupNeeded() {
  modal(`<h2>✨ Connect ${aiName()} first</h2><p>To get reflections, add your ${aiName()} API key once in Settings > AI. It only takes a few minutes, and I'll walk you through it there. You can also switch between Claude, ChatGPT and Gemini there.</p>
    <div class="modal-actions"><button class="btn" data-close>Not now</button><button class="btn primary" id="goAi">Open AI settings</button></div>`,
  { onOpen: (c, close) => { $('#goAi', c).onclick = () => { close(); go({ name: 'settings', tab: 'claude' }); }; } });
}

// ---------- guided routines ----------
function startRoutine(nbId) {
  const nb = nbById(nbId);
  if (!nb || !nb.routine || !nb.routine.questions.length) { newEntry(nbId); return; }
  const qs = nb.routine.questions;
  const answers = new Array(qs.length).fill('');
  let mood = null, step = -1;
  const draw = (card, close) => {
    const total = qs.length + 1;
    const pct = Math.round(((step + 1) / total) * 100);
    let inner;
    if (step === -1) {
      inner = `<p class="note">${esc(nb.routine.name)} · Step 1 of ${total}</p><h2>How are you feeling?</h2>
        <div class="moods" style="justify-content:center;margin:20px 0">${MOODS.map(m => `<button class="mood-btn ${mood === m.v ? 'on' : ''}" style="font-size:40px" data-v="${m.v}" title="${m.label}">${m.e}</button>`).join('')}</div>`;
    } else {
      const lm = /^([^:]{1,20}):\s+(.+)$/.exec(qs[step]);
      inner = `<p class="note">${esc(nb.routine.name)} · Step ${step + 2} of ${total}</p>${lm ? `<div class="sym-label" style="margin-top:12px">${esc(lm[1])}</div><h2 style="margin-top:2px">${esc(lm[2])}</h2>` : `<h2>${esc(qs[step])}</h2>`}
        <textarea id="rAns" rows="6" style="width:100%;font-family:var(--entry-font);font-size:var(--entry-size)" placeholder="Write as much or as little as you like…">${esc(answers[step])}</textarea>
        ${step === qs.length - 1 && nb.routine.closing ? `<p class="routine-closing">${esc(nb.routine.closing)}</p>` : ''}
        <p class="note">${S.platform === 'android' ? 'Tip: tap the 🎤 on your keyboard to speak instead of typing.' : 'Tip: press Windows key + H to speak instead of typing.'}</p>`;
    }
    card.innerHTML = `<div class="progress"><i style="width:${pct}%"></i></div>${inner}
      <div class="modal-actions"><button class="btn ghost" id="rCancel">Cancel</button><span class="spacer"></span>
      ${step > -1 ? '<button class="btn" id="rBack">Back</button>' : ''}${step >= 0 ? '<button class="btn" id="rSkip">Skip</button>' : ''}
      <button class="btn primary" id="rNext">${step === qs.length - 1 ? 'Finish ✓' : 'Next'}</button></div>`;
    $$('.mood-btn', card).forEach(b => b.onclick = () => { mood = Number(b.dataset.v); step++; draw(card, close); });
    const keep = () => { const t = $('#rAns', card); if (t) answers[step] = t.value; };
    if ($('#rAns', card)) { $('#rAns', card).focus(); }
    $('#rCancel', card).onclick = close;
    if ($('#rBack', card)) $('#rBack', card).onclick = () => { keep(); step--; draw(card, close); };
    if ($('#rSkip', card)) $('#rSkip', card).onclick = () => { answers[step] = ''; next(); };
    $('#rNext', card).onclick = () => { keep(); next(); };
    function next() {
      if (step < qs.length - 1) { step++; draw(card, close); return; }
      close();
      const html = qs.map((q, i) => answers[i].trim() ? `<h2>${esc(q)}</h2><p>${esc(answers[i].trim()).replace(/\n/g, '<br>')}</p>` : '').join('') +
        (nb.routine.closing ? `<p><i>${esc(nb.routine.closing)}</i></p>` : '');
      newEntry(nb.id, { title: `${nb.routine.name} · ${fmtShort(todayStr())}`, html, mood });
    }
  };
  modal('', { onOpen: draw });
}
