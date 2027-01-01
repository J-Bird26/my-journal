/* My Journal - shared helpers, data and look */
'use strict';

const S = { data: null, view: { name: 'home' }, saveTimer: null, encrypted: false };

// ---------- small helpers ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const todayStr = () => dateStr(new Date());
const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fmtLong = (s) => parseDate(s).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const fmtShort = (s) => parseDate(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const fmtTime = (t) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); const d = new Date(); d.setHours(h, m); return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return dateStr(d); };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const wordCount = (t) => (String(t || '').match(/\S+/g) || []).length;
const imgUrl = (f) => (window.MEDIA_BASE || 'journal://images/') + encodeURIComponent(f);

function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), ms);
}

function modal(html, { onOpen, wide } = {}) {
  const m = $('#modal'), card = $('#modalCard');
  card.innerHTML = html;
  card.style.width = wide ? 'min(860px, 94vw)' : '';
  m.classList.remove('hidden');
  const close = () => { m.classList.add('hidden'); card.innerHTML = ''; };
  m.onclick = (e) => { if (e.target === m) close(); };
  $$('[data-close]', card).forEach(b => b.onclick = close);
  if (onOpen) onOpen(card, close);
  return close;
}

function confirmBox(title, text, okLabel = 'Yes', danger = false) {
  return new Promise(res => {
    modal(`<h2>${esc(title)}</h2><p>${text}</p><div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" id="okBtn">${esc(okLabel)}</button></div>`, {
      onOpen: (card, close) => {
        $('#okBtn', card).onclick = () => { close(); res(true); };
        $$('[data-close]', card).forEach(b => b.addEventListener('click', () => res(false)));
      }
    });
  });
}

async function busy(btn, fn) {
  const old = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spin">⏳</span> Working…';
  try { return await fn(); } catch (e) { toast(cleanErr(e), 5000); } finally { btn.disabled = false; btn.innerHTML = old; }
}
const cleanErr = (e) => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

// ---------- moods ----------
const MOODS = [
  { v: 1, e: '😢', label: 'Awful', color: '#8c9bb5' },
  { v: 2, e: '😕', label: 'Not great', color: '#a7b6cf' },
  { v: 3, e: '😐', label: 'Okay', color: '#e3c770' },
  { v: 4, e: '🙂', label: 'Good', color: '#8fc49a' },
  { v: 5, e: '😄', label: 'Great', color: '#e98ca2' }
];
const moodOf = (v) => MOODS.find(m => m.v === v);

// ---------- covers, themes, fonts ----------
const COVERS = { rose: '#c9787f', peach: '#fd9f7b', sage: '#6f9a76', sky: '#5a8dbb', lilac: '#8c78c8', night: '#2e386c', sunset: '#f78ca0', mint: '#6cc5a6',
  gold: '#d4a24c', leather: '#7a4d3a', polka: '#e98ca2', stripes: '#d6a974', floral: '#c98db4', starry: '#4b3a72', ocean: '#2f7fa3', charcoal: '#4a4d52' };
const THEMES = [
  { id: 'midnight', name: 'Midnight', c: ['#0d0f14', '#151821', '#a78bfa'] },
  { id: 'rose', name: 'Rose Night', c: ['#140e11', '#1d1519', '#f29bb7'] },
  { id: 'ocean', name: 'Deep Ocean', c: ['#0b1418', '#111d23', '#5ec4d6'] },
  { id: 'forest', name: 'Forest', c: ['#0e130f', '#151c17', '#8fd19e'] },
  { id: 'espresso', name: 'Espresso', c: ['#15110f', '#1e1916', '#e3a177'] },
  { id: 'linen', name: 'Linen (light)', c: ['#f6f3ee', '#ffffff', '#c9787f'] },
  { id: 'blush', name: 'Blush (light)', c: ['#fbf1f3', '#ffffff', '#d9718a'] },
  { id: 'sage', name: 'Sage (light)', c: ['#f1f4ef', '#ffffff', '#5f9168'] },
  { id: 'lavender', name: 'Lavender (light)', c: ['#f4f2fa', '#ffffff', '#8c78c8'] },
  { id: 'sunshine', name: 'Sunshine (light)', c: ['#fbf7ec', '#ffffff', '#d9972b'] }
];
const DARK_THEMES = ['midnight', 'rose', 'ocean', 'forest', 'espresso'];
const FONTS = [
  { id: 'Inter', label: 'Inter', note: 'Clean & modern' },
  { id: 'Lora', label: 'Lora', note: 'Classic book' },
  { id: 'Merriweather', label: 'Merriweather', note: 'Easy reading' },
  { id: 'Playfair Display', label: 'Playfair', note: 'Elegant' },
  { id: 'Nunito', label: 'Nunito', note: 'Soft & round' },
  { id: 'Caveat', label: 'Caveat', note: 'Handwritten' },
  { id: 'Patrick Hand', label: 'Patrick Hand', note: 'Neat handwriting' },
  { id: 'Segoe UI', label: 'Segoe UI', note: 'Windows standard' },
  { id: 'Georgia', label: 'Georgia', note: 'Traditional' }
];
const NB_ICONS = ['🙏', '☀️', '🌙', '📔', '💭', '🌸', '🌿', '💖', '✨', '🌈', '🎯', '💪', '🧘', '🍀', '🦋', '🌻', '📚', '✈️', '🍳', '🎨', '🎵', '👶', '🐾', '🏡', '💼', '🙌', '🕊️', '⭐', '🌊', '🔥'];

function notebookColor(nb) { return nb && nb.cover && nb.cover.type === 'preset' ? (COVERS[nb.cover.value] || '#c9787f') : 'var(--accent)'; }
function coverStyle(nb) {
  if (!nb || !nb.cover) return { cls: 'cover-rose', style: '' };
  if (nb.cover.type === 'image') return { cls: '', style: `background-image:url('${imgUrl(nb.cover.value)}')` };
  return { cls: 'cover-' + nb.cover.value, style: '' };
}

// black or white words, whichever is easier to read on this color
function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#14110f' : '#ffffff';
}

function applyLook(st) {
  st = st || {};
  const b = document.body;
  b.dataset.theme = st.theme || 'midnight';
  const r = document.documentElement.style;
  if (st.accent) { b.style.setProperty('--accent', st.accent); b.style.setProperty('--accent-ink', inkOn(st.accent)); }
  else { b.style.removeProperty('--accent'); b.style.removeProperty('--accent-ink'); }
  // a dark color of your own disappears as an icon or link on a dark page, so those get a lighter shade of it
  if (st.accent && inkOn(st.accent) === '#ffffff' && DARK_THEMES.includes(b.dataset.theme)) b.style.setProperty('--accent-text', `color-mix(in srgb, ${st.accent} 45%, white)`); else b.style.removeProperty('--accent-text');
  r.setProperty('--ui-font', `'${st.uiFont || 'Inter'}'`);
  r.setProperty('--title-font', `'${st.titleFont || 'Inter'}'`);
  r.setProperty('--entry-font', `'${st.entryFont || 'Lora'}'`);
  r.setProperty('--entry-size', (st.entrySize || 17) + 'px');
  if (window.api && window.api.setBarColor) setTimeout(() => window.api.setBarColor(getComputedStyle(b).getPropertyValue('--bg').trim(), !DARK_THEMES.includes(b.dataset.theme)), 0);
}

// ---------- defaults ----------
const DEFAULT_ACTIVITIES = [
  ['😴', 'Good sleep'], ['🏃', 'Exercise'], ['🚶', 'Time outside'], ['👨‍👩‍👧', 'Family'], ['👯', 'Friends'], ['💼', 'Work'],
  ['📚', 'Reading'], ['🎨', 'Creative'], ['🧘', 'Meditation'], ['🙏', 'Prayer'], ['🍎', 'Ate well'], ['☕', 'Me time'],
  ['🐾', 'Pets'], ['🧹', 'Chores'], ['✈️', 'Travel'], ['📱', 'Lots of screen time'], ['😣', 'Stress'], ['🤒', 'Feeling sick']
].map(([emoji, name]) => ({ id: uid(), emoji, name }));

function defaultData() {
  const now = new Date().toISOString();
  return {
    version: 1,
    notebooks: [
      {
        id: uid(), name: 'Gratitude Journal', icon: '🙏', cover: { type: 'preset', value: 'gold' }, createdAt: now,
        prompts: ['What are three things you are grateful for today?', 'Who made your day a little better, and how?', 'What small moment made you smile?',
          'What is something you have now that you once wished for?', 'What about your body or health are you thankful for?', 'What is a place you love, and why?',
          'What is a challenge that taught you something good?', 'Which simple pleasure did you enjoy today?'],
        template: EDITION === 'personal' ? gratitudeTemplate() : standardGratitudeTemplate(),
        routine: null
      },
      {
        id: uid(), name: 'Daily Journal', icon: '☀️', cover: { type: 'preset', value: 'peach' }, createdAt: now,
        prompts: ['How are you feeling right now, honestly?', 'What is your main focus today?', 'What would make today great?', 'What is one thing you are looking forward to?',
          'What is something you want to remember about today?', 'What is on your mind this morning?'],
        template: '',
        routine: { name: 'Morning routine', questions: ['How did you sleep, and how do you feel right now?', 'What are you grateful for this morning?',
          'What is your intention for today?', 'What are the top 3 things you want to get done?', 'What would make today great?', 'What is one kind thing you will do for yourself today?'] }
      },
      {
        id: uid(), name: 'Nightly Journal', icon: '🌙', cover: { type: 'preset', value: 'starry' }, createdAt: now,
        prompts: ['What went well today?', 'What was hard today, and how did you handle it?', 'What did you learn today?', 'Who are you thankful for tonight?',
          'What would you like to let go of before sleep?', 'What are you looking forward to tomorrow?'],
        template: EDITION === 'personal' ? nightlyReviewTemplate() : '',
        routine: EDITION === 'personal' ? nightlyReviewRoutine() : standardEveningRoutine()
      }
    ],
    entries: [],
    settings: {
      theme: 'midnight', accent: '', uiFont: 'Inter', titleFont: 'Inter', entryFont: 'Lora', entrySize: 17, paper: 'plain', lookVersion: 2,
      reminders: [], closeToTray: true, startWithWindows: false, autoLockMinutes: 0,
      backup: { folder: '', auto: true }, activities: DEFAULT_ACTIVITIES, location: null, autoWeather: true, tempUnit: 'F',
      name: '', onboarded: false, aiPersona: 'gentle', autoTags: { mode: 'suggest', claude: false }, aiProvider: 'claude', openaiModel: '', geminiModel: ''
    }
  };
}

// plain starter templates for the standard copy
function standardGratitudeTemplate() {
  return '<h2>Today I am grateful for</h2><ol><li><br></li><li><br></li><li><br></li></ol><p><b>The best part of today was</b> </p>';
}
function standardEveningRoutine() {
  return { name: 'Evening routine', questions: ['What went well today?', 'What was hard today, and how did you handle it?', 'What are three things you are grateful for tonight?',
    'What did you learn about yourself today?', 'What would you like to let go of before sleep?', 'What is one thing you are looking forward to tomorrow?'] };
}
function migrate(d) {
  const def = defaultData();
  d.notebooks = d.notebooks || def.notebooks;
  d.entries = d.entries || [];
  d.settings = Object.assign({}, def.settings, d.settings || {});
  if (!Array.isArray(d.settings.activities)) d.settings.activities = def.settings.activities;
  for (const nb of d.notebooks) { nb.prompts = nb.prompts || []; if (nb.routine === undefined) nb.routine = null; }
  for (const e of d.entries) { e.tags = e.tags || []; e.activities = e.activities || []; }
  d.deleted = d.deleted || {};
  d.daylogs = d.daylogs || [];
  d.weekrecaps = d.weekrecaps || [];
  d.calmlogs = d.calmlogs || [];
  if (!Array.isArray(d.settings.symptoms)) d.settings.symptoms = defaultSymptoms();
  if (!d.settings.lookVersion || d.settings.lookVersion < 2) {
    // new modern look: dark by default (asked for on 2026-12-13)
    Object.assign(d.settings, { theme: 'midnight', accent: '', uiFont: 'Inter', titleFont: 'Inter', paper: 'plain', lookVersion: 2 });
  }
  d.settings.sync = d.settings.sync || { enabled: false, lastAt: '' };
  if (EDITION !== 'personal') { d.settings.gratitudeTemplateV1 = true; d.settings.nightlyReviewV1 = true; }
  if (!d.settings.gratitudeTemplateV1) {
    // personal copy only: gratitude template from personal.js (2026-12-13)
    const nb = d.notebooks.find(n => /gratitude/i.test(n.name));
    if (nb) { nb.template = gratitudeTemplate(); nb.updatedAt = ''; }
    d.settings.gratitudeTemplateV1 = true;
  }
  if (!d.settings.nightlyReviewV1) {
    // personal copy only: nightly template and routine from personal.js (2026-12-13)
    const nb = d.notebooks.find(n => /night/i.test(n.name));
    if (nb) { nb.template = nightlyReviewTemplate(); nb.routine = nightlyReviewRoutine(); nb.updatedAt = ''; }
    d.settings.nightlyReviewV1 = true;
  }
  return d;
}

// ---------- change tracking (so syncing knows what is newest) ----------
const SYNC_SETTINGS = ['activities', 'name', 'location', 'autoWeather', 'tempUnit', 'aiPersona', 'symptoms', 'symptomsInAi', 'symptomHidden', 'homeCards', 'homeHide', 'autoTags', 'aiProvider', 'openaiModel', 'geminiModel', 'lbInAi', 'inboxNotebook'];

// ---------- which AI (Claude, ChatGPT or Gemini, picked in Settings > AI) ----------
const AI_PROVIDERS = { claude: 'Claude', chatgpt: 'ChatGPT', gemini: 'Gemini' };
function aiProvider() { return AI_PROVIDERS[(S.data && S.data.settings.aiProvider)] ? S.data.settings.aiProvider : 'claude'; }
function aiName() { return AI_PROVIDERS[aiProvider()]; }
function aiP(p) { return Object.assign({ persona: S.data.settings.aiPersona, provider: aiProvider(), openaiModel: S.data.settings.openaiModel || '', geminiModel: S.data.settings.geminiModel || '' }, p || {}); }
const aiHasKey = () => window.api.aiHasKey(aiProvider());
function trackChanges() {
  if (!S.data) return;
  const now = new Date().toISOString();
  const first = !S.snap;
  const snap = S.snap || (S.snap = new Map());
  const seen = new Set();
  for (const kind of ['entries', 'notebooks', 'daylogs', 'weekrecaps', 'calmlogs']) for (const x of (S.data[kind] || [])) {
    seen.add(x.id);
    const j = JSON.stringify(Object.assign({}, x, { updatedAt: 0 }));
    const prev = snap.get(x.id);
    if ((prev !== undefined && prev !== j) || !x.updatedAt) x.updatedAt = now;
    snap.set(x.id, j);
  }
  if (!first) for (const id of Array.from(snap.keys())) {
    if (id !== '__settings' && !seen.has(id)) { S.data.deleted = S.data.deleted || {}; S.data.deleted[id] = now; snap.delete(id); }
  }
  const sj = JSON.stringify(SYNC_SETTINGS.map(k => S.data.settings[k]));
  if (!first && snap.get('__settings') !== sj) S.data.settings.syncedAt = now;
  snap.set('__settings', sj);
}
function resetSnap() { S.snap = null; trackChanges(); }

// ---------- saving ----------
function save(now = false) {
  clearTimeout(S.saveTimer);
  trackChanges();
  if (typeof scheduleAutoSync === 'function') scheduleAutoSync();
  if (typeof nestSoon === 'function') nestSoon();
  const go = async () => {
    S.saveTimer = null;
    try { await window.api.save(S.data); setSaveState('Saved'); }
    catch (e) { setSaveState('Not saved!'); toast('Could not save: ' + cleanErr(e), 5000); }
  };
  setSaveState('Saving…');
  if (now) return go();
  S.saveTimer = setTimeout(go, 600);
}
function setSaveState(t) { const el = $('#saveState'); if (el) el.textContent = t; }

// ---------- lookups ----------
const nbById = (id) => S.data.notebooks.find(n => n.id === id);
const entryById = (id) => S.data.entries.find(e => e.id === id);
const sortEntries = (list) => list.slice().sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
const entriesOf = (nbId) => sortEntries(S.data.entries.filter(e => e.notebookId === nbId));
const activityById = (id) => (S.data.settings.activities || []).find(a => a.id === id);
const firstImage = (html) => { const m = /data-file="([^"]+)"/.exec(html || ''); return m ? m[1] : null; };
const allImages = (html) => Array.from(String(html || '').matchAll(/<img[^>]*data-file="([^"]+)"/g)).map(m => m[1]);
function plainText(html) {
  const d = document.createElement('div'); d.innerHTML = html || '';
  d.querySelectorAll('audio').forEach(a => a.remove());
  // keep lines apart, or the last word of one bullet sticks to the first word of the next
  d.querySelectorAll('p, li, h1, h2, h3, blockquote, div, br, hr').forEach(x => x.after('\n'));
  d.querySelectorAll('ul, ol, li > p, li > div').forEach(x => x.before('\n'));
  return d.textContent.replace(/[ \t]*\n\s*/g, '\n').trim();
}

function entryCard(e, { showNb = true, snippet } = {}) {
  const nb = nbById(e.notebookId);
  const d = parseDate(e.date);
  const img = firstImage(e.html);
  const mood = moodOf(e.mood);
  const text = snippet || (e.text || '').slice(0, 220);
  const el = h(`<div class="card entry-card">
    <div class="entry-date"><div class="d">${d.getDate()}</div><div class="m">${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() : ''}</div></div>
    <div class="entry-body">
      <h3>${mood ? `<span title="${mood.label}">${mood.e}</span>` : ''}${esc(e.title || 'Untitled')}${e.favorite ? ' <span title="Favorite">⭐</span>' : ''}
        ${showNb && nb ? `<span class="nb-chip">${nb.icon || ''} ${esc(nb.name)}</span>` : ''}</h3>
      <p>${snippet ? text : esc(text) || '<i>Nothing written yet</i>'}</p>
      <div>${(e.tags || []).map(t => `<span class="tag">#${esc(t)}</span>`).join('')}${e.weather ? `<span class="nb-chip">${e.weather.icon} ${e.weather.temp}°${e.weather.unit}</span>` : ''}</div>
    </div>
    ${img ? `<img class="entry-thumb" src="${imgUrl(img)}" alt="">` : ''}
  </div>`);
  el.onclick = () => go({ name: 'entry', id: e.id });
  return el;
}

function entryList(list, opts) {
  const wrap = h('<div class="entry-list"></div>');
  if (!list.length) { wrap.appendChild(h(`<div class="empty"><div class="big">${(opts && opts.emptyIcon) || '📝'}</div>${(opts && opts.empty) || 'No entries yet.'}</div>`)); return wrap; }
  // long lists come in parts, so a big journal opens quickly and older entries can still be reached
  const part = (opts && opts.limit) || 400;
  const more = (from) => {
    for (const e of list.slice(from, from + part)) wrap.appendChild(entryCard(e, opts));
    const left = list.length - from - part;
    if (left <= 0) return;
    const b = h(`<button class="btn entry-more">Show ${Math.min(left, part)} more (${left} left)</button>`);
    b.onclick = () => { b.remove(); more(from + part); };
    wrap.appendChild(b);
  };
  more(0);
  return wrap;
}

// streak & stats helpers
function daySet(list = S.data.entries) { return new Set(list.map(e => e.date)); }
function streaks(list) {
  const days = daySet(list);
  let cur = 0, d = todayStr();
  if (!days.has(d)) d = addDays(d, -1);
  while (days.has(d)) { cur++; d = addDays(d, -1); }
  const sorted = Array.from(days).sort();
  let best = 0, run = 0, prev = null;
  for (const s of sorted) { run = prev && addDays(prev, 1) === s ? run + 1 : 1; best = Math.max(best, run); prev = s; }
  return { current: cur, best, wroteToday: days.has(todayStr()) };
}
