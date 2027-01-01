/* My Journal - symptom logger: tap what you notice in your body each day */
'use strict';

const SYMPTOM_GROUPS = ['Energy', 'Sleep', 'Pain', 'Body', 'Mind', 'Cravings', 'Skin', 'Mine'];
function defaultSymptoms() {
  const s = (group, emoji, name) => ({ id: 's-' + name.toLowerCase().replace(/[^a-z]+/g, '-'), group, emoji, name });
  return [
    s('Energy', '⚡', 'Energetic'), s('Energy', '🙂', 'Steady'), s('Energy', '😴', 'Tired'), s('Energy', '🪫', 'Exhausted'),
    s('Sleep', '💤', 'Slept great'), s('Sleep', '🌀', 'Restless'), s('Sleep', '🦉', 'Trouble sleeping'), s('Sleep', '⏰', 'Woke up a lot'),
    s('Pain', '🤕', 'Headache'), s('Pain', '💢', 'Back pain'), s('Pain', '🦴', 'Joint pain'), s('Pain', '💪', 'Sore muscles'), s('Pain', '😣', 'Stomach pain'),
    s('Body', '🎈', 'Bloated'), s('Body', '🤢', 'Nausea'), s('Body', '🔥', 'Hot flashes'), s('Body', '💫', 'Dizzy'), s('Body', '🤧', 'Stuffy nose'),
    s('Mind', '🎯', 'Focused'), s('Mind', '🌫️', 'Brain fog'), s('Mind', '😟', 'Anxious'), s('Mind', '😤', 'Irritable'), s('Mind', '🧘', 'Calm'),
    s('Cravings', '🍫', 'Sweet'), s('Cravings', '🥨', 'Salty'), s('Cravings', '🍞', 'Carbs'),
    s('Skin', '✨', 'Glowing'), s('Skin', '🔴', 'Breakouts'), s('Skin', '🏜️', 'Dry skin'), s('Skin', '💧', 'Oily skin')
  ];
}

const symptomById = (id) => S.data.settings.symptoms.find(s => s.id === id);
const dayLog = (date) => S.data.daylogs.find(d => d.date === date);
function dayLogFor(date) {
  let d = dayLog(date);
  if (!d) { d = { id: 'day-' + date, date, symptoms: [], note: '', updatedAt: '' }; S.data.daylogs.push(d); }
  return d;
}
const daySymptoms = (date) => { const d = dayLog(date); return d ? d.symptoms.map(symptomById).filter(Boolean) : []; };
// logged = something was tapped, or "Feeling fine" was
const bodyLogged = (date) => { const d = dayLog(date); return !!d && (!!d.fine || daySymptoms(date).length > 0); };

// How strong: 1 mild, 2 medium, 3 strong. Days logged before 1.14 have no level. Nice things, energy and sleep have none.
const LEVELS = ['', 'mild', 'medium', 'strong'];
const GOOD_SYMPTOMS = ['s-energetic', 's-steady', 's-slept-great', 's-focused', 's-calm', 's-glowing'];
const hasLevels = (s) => !GOOD_SYMPTOMS.includes(s.id) && s.group !== 'Energy' && s.group !== 'Sleep';
const levelOf = (log, s) => (log && hasLevels(s) && log.levels && log.levels[s.id]) || 0;
const levelDots = (n) => n ? `<span class="lv" title="${LEVELS[n]}">${'●'.repeat(n)}</span>` : '';

const TOP_GROUPS = ['Energy', 'Sleep']; // always open; the rest are one line each until tapped
const GROUP_ICONS = { Energy: '⚡', Sleep: '💤', Pain: '🤕', Body: '🧍', Mind: '💭', Cravings: '🍫', Skin: '✨', Mine: '⭐' };
const groupName = (g) => (g === 'Mine' ? 'My own' : g);
const hiddenGroups = () => S.data.settings.symptomHidden || [];
function usualSymptoms() {
  const since = addDays(todayStr(), -60), n = {};
  for (const d of S.data.daylogs) if (d.date >= since) for (const id of d.symptoms) n[id] = (n[id] || 0) + 1;
  return Object.keys(n).filter(id => { const s = symptomById(id); return s && n[id] >= 2 && !TOP_GROUPS.includes(s.group) && !hiddenGroups().includes(s.group); })
    .sort((a, b) => n[b] - n[a]).slice(0, 4).map(symptomById);
}

// ---------- the log sheet ----------
// Short on purpose: energy, sleep, the few things this person usually logs, then one line per other group.
function openBodyLog(date, after) {
  date = date || todayStr();
  let log = null, openGroup = '', noteOpen = false, ownOpen = false;
  const load = () => { log = dayLog(date) || { symptoms: [], note: '' }; noteOpen = !!log.note; };
  const edit = () => (log = dayLogFor(date)); // a day is only stored once something is changed
  const dot = (s) => {
    const on = log.symptoms.includes(s.id), lv = on ? levelOf(log, s) : 0;
    return `<button class="sym ${on ? 'on' : ''} ${lv ? 'lv' + lv : ''}" data-s="${esc(s.id)}" aria-pressed="${on}" aria-label="${esc(s.name)}${lv ? ', ' + LEVELS[lv] : ''}"><span class="sym-dot">${esc(s.emoji)}</span><span class="sym-name">${esc(s.name)}</span>${levelDots(lv)}</button>`;
  };
  const picked = (g) => log.symptoms.map(symptomById).filter(s => s && s.group === g).map(s => `<span>${esc(s.emoji)} ${esc(s.name)} ${levelDots(levelOf(log, s))}</span>`).join('');

  modal('', {
    onOpen: (card, close) => {
      const finish = () => { close(); if (after) after(); };
      const draw = () => {
        const list = S.data.settings.symptoms, of = (g) => list.filter(s => s.group === g);
        const groups = SYMPTOM_GROUPS.filter(g => of(g).length && !hiddenGroups().includes(g));
        const usual = usualSymptoms(), today = date === todayStr(), yd = addDays(date, -1);
        const empty = !log.symptoms.length && !log.fine;
        card.innerHTML = `<div class="body-log">
          <div class="bl-head"><h2>How's your body?</h2><button class="btn ghost small" id="blCustom">Customize</button></div>
          <div class="bl-day"><button class="icon-btn" id="blPrev" aria-label="Day before">‹</button><span>${today ? 'Today' : date === addDays(todayStr(), -1) ? 'Yesterday' : fmtShort(date)}</span><button class="icon-btn" id="blNext" aria-label="Day after" ${today ? 'disabled' : ''}>›</button></div>
          <div class="bl-quick"><button class="chip ${log.fine ? 'on' : ''}" id="blFine" aria-pressed="${!!log.fine}">👍 Feeling fine</button>
            ${empty && daySymptoms(yd).length ? '<button class="chip" id="blSame">↺ Same as the day before</button>' : ''}</div>
          ${groups.filter(g => TOP_GROUPS.includes(g)).map(g => `<div class="sym-label">${g}</div><div class="sym-grid">${of(g).map(dot).join('')}</div>`).join('')}
          ${usual.length ? `<div class="sym-label">Your usual</div><div class="sym-grid">${usual.map(dot).join('')}</div>` : ''}
          <p class="note bl-hint">Tap a symptom again if it's stronger:<br><span>● mild</span> &nbsp; <span>●● medium</span> &nbsp; <span>●●● strong</span></p>
          <div class="bl-groups">${groups.filter(g => !TOP_GROUPS.includes(g)).map(g => `<div class="bl-group ${g === openGroup ? 'open' : ''}" data-g="${g}">
            <button class="bl-row" aria-expanded="${g === openGroup}"><span class="bl-ico">${GROUP_ICONS[g]}</span><b>${groupName(g)}</b><span class="bl-picked">${picked(g)}</span><span class="bl-arrow">›</span></button>
            <div class="sym-grid">${of(g).map(dot).join('')}</div></div>`).join('')}</div>
          <div class="bl-extra"><button class="btn ghost small ${ownOpen ? 'hidden' : ''}" id="blOwn">＋ Add your own</button><button class="btn ghost small ${noteOpen ? 'hidden' : ''}" id="blNote">✏️ Add a note</button></div>
          <div class="row ${ownOpen ? '' : 'hidden'}" id="blOwnRow"><input type="text" id="symNew" placeholder="For example: Migraine" style="flex:1;min-width:0"><button class="btn small" id="symAdd">Add</button></div>
          <textarea id="symNote" class="${noteOpen ? '' : 'hidden'}" rows="2" placeholder="Anything else you noticed?" aria-label="Note for this day">${esc(log.note || '')}</textarea>
          <div class="bl-foot"><button class="btn primary" id="symDone">Done</button></div></div>`;
        wire();
      };
      // after a tap only the buttons change, so nothing jumps around
      const refresh = () => {
        $$('.sym', card).forEach(b => { const t = h(dot(symptomById(b.dataset.s))); b.className = t.className; b.innerHTML = t.innerHTML; ['aria-pressed', 'aria-label'].forEach(k => b.setAttribute(k, t.getAttribute(k))); });
        $$('.bl-group', card).forEach(g => { $('.bl-picked', g).innerHTML = picked(g.dataset.g); });
        $('#blFine', card).classList.toggle('on', !!log.fine); $('#blFine', card).setAttribute('aria-pressed', !!log.fine);
        const same = $('#blSame', card); if (same && (log.symptoms.length || log.fine)) same.remove();
      };
      const tap = (s) => {
        edit();
        const on = log.symptoms.includes(s.id), next = !on ? 1 : hasLevels(s) ? ((log.levels || {})[s.id] || 1) + 1 : 4;
        log.levels = Object.assign({}, log.levels);
        if (next > 3) { log.symptoms = log.symptoms.filter(x => x !== s.id); delete log.levels[s.id]; }
        else {
          // one energy level a day: picking another replaces it
          if (!on && s.group === 'Energy') log.symptoms = log.symptoms.filter(x => (symptomById(x) || {}).group !== 'Energy');
          if (!on) log.symptoms = log.symptoms.concat(s.id);
          if (hasLevels(s)) { log.levels[s.id] = next; log.fine = false; }
        }
        save(); refresh();
      };
      const move = (n) => { const d = addDays(date, n); if (d > todayStr()) return; date = d; openGroup = ''; ownOpen = false; load(); draw(); };
      const wire = () => {
        $$('.sym', card).forEach(b => b.onclick = () => tap(symptomById(b.dataset.s)));
        $$('.bl-row', card).forEach(b => b.onclick = () => {
          const g = b.parentNode.dataset.g; openGroup = openGroup === g ? '' : g;
          $$('.bl-group', card).forEach(x => { const o = x.dataset.g === openGroup; x.classList.toggle('open', o); $('.bl-row', x).setAttribute('aria-expanded', o); });
        });
        $('#blPrev', card).onclick = () => move(-1);
        $('#blNext', card).onclick = () => move(1);
        $('#blFine', card).onclick = () => { edit(); log.fine = !log.fine; save(); refresh(); };
        if ($('#blSame', card)) $('#blSame', card).onclick = () => { const y = dayLog(addDays(date, -1)); edit(); log.symptoms = y.symptoms.slice(); log.levels = Object.assign({}, y.levels); save(); draw(); };
        $('#blOwn', card).onclick = () => { ownOpen = true; $('#blOwn', card).classList.add('hidden'); $('#blOwnRow', card).classList.remove('hidden'); $('#symNew', card).focus(); };
        $('#blNote', card).onclick = () => { noteOpen = true; $('#blNote', card).classList.add('hidden'); $('#symNote', card).classList.remove('hidden'); $('#symNote', card).focus(); };
        $('#symNote', card).oninput = (ev) => { edit(); log.note = ev.target.value; save(); };
        const add = () => {
          const name = $('#symNew', card).value.trim();
          if (!name) return;
          let s = S.data.settings.symptoms.find(x => x.name.toLowerCase() === name.toLowerCase());
          if (!s) { s = { id: 's-' + uid(), group: 'Mine', emoji: '⭐', name }; S.data.settings.symptoms.push(s); }
          if (hiddenGroups().includes(s.group)) S.data.settings.symptomHidden = hiddenGroups().filter(g => g !== s.group);
          ownOpen = false; openGroup = s.group;
          if (!log.symptoms.includes(s.id)) tap(s);
          save(); draw();
        };
        $('#symAdd', card).onclick = add;
        $('#symNew', card).onkeydown = (ev) => { if (ev.key === 'Enter') add(); };
        $('#blCustom', card).onclick = customize;
        $('#symDone', card).onclick = finish;
      };
      // which groups show here
      const customize = () => {
        card.innerHTML = `<div class="body-log"><h2>What do you want to track?</h2><p class="note">Turn off what you don't need. Nothing you already logged is lost.</p>
          ${SYMPTOM_GROUPS.filter(g => S.data.settings.symptoms.some(s => s.group === g)).map(g => `<label class="bl-pick"><span class="bl-ico">${GROUP_ICONS[g]}</span><b>${groupName(g)}</b><input type="checkbox" data-hg="${g}" ${hiddenGroups().includes(g) ? '' : 'checked'}></label>`).join('')}
          <div class="modal-actions"><button class="btn" id="blEdit">Edit single symptoms</button><button class="btn primary" id="blBack">Done</button></div></div>`;
        $$('[data-hg]', card).forEach(c => c.onchange = () => { S.data.settings.symptomHidden = $$('[data-hg]', card).filter(x => !x.checked).map(x => x.dataset.hg); save(); });
        $('#blBack', card).onclick = () => { draw(); card.scrollTop = 0; };
        card.scrollTop = 0;
        $('#blEdit', card).onclick = () => { close(); go({ name: 'settings', tab: 'activities' }); const c = $('#symCard'); if (c) c.scrollIntoView(); };
      };
      load(); draw(); card.scrollTop = 0;
    }
  });
}

// small row of a day's symptoms, used in the calendar day panel
function symptomSummary(date) {
  const log = dayLog(date), list = daySymptoms(date);
  return (log && log.fine ? '<span class="chip on small">👍 Feeling fine</span> ' : '') + list.map(s => `<span class="chip on small">${esc(s.emoji)} ${esc(s.name)} ${levelDots(levelOf(log, s))}</span>`).join(' ');
}

// ---------- insights ----------
function symptomStats(since) {
  const logs = S.data.daylogs.filter(d => d.date >= since && (d.symptoms.length || d.fine));
  const moods = dayMoods(S.data.entries.filter(e => e.date >= since));
  const moodDays = Object.keys(moods);
  const overall = moodDays.length ? moodDays.reduce((a, d) => a + moods[d], 0) / moodDays.length : null;
  const out = new Map();
  for (const d of logs) for (const id of d.symptoms) {
    const s = symptomById(id); if (!s) continue;
    const o = out.get(id) || { s, n: 0, moods: [] };
    o.n++; if (moods[d.date] != null) o.moods.push(moods[d.date]);
    out.set(id, o);
  }
  const list = Array.from(out.values()).sort((a, b) => b.n - a.n);
  for (const o of list) o.diff = (overall != null && o.moods.length >= 2) ? o.moods.reduce((a, b) => a + b, 0) / o.moods.length - overall : null;
  return { days: logs.length, list, logs };
}

// "Headache came up on 4 of 5 days with Lots of screen time, and 1 of 6 other days."
function symptomLinks(st) {
  const did = {};
  for (const e of S.data.entries) if ((e.activities || []).length) did[e.date] = (did[e.date] || []).concat(e.activities);
  const sleep = S.data.settings.symptoms.filter(s => s.group === 'Sleep').map(s => s.id);
  const slept = (d) => d.symptoms.filter(id => sleep.includes(id));
  const outcomes = st.list.map(x => x.s).filter(hasLevels).map(s => s.id);
  const acts = BodyStats.goesWith(st.logs.map(d => ({ symptoms: d.symptoms, factors: did[d.date] || null })), outcomes, S.data.settings.activities.map(a => a.id));
  const nights = BodyStats.goesWith(st.logs.map(d => ({ symptoms: d.symptoms, factors: slept(d).length ? slept(d) : null })), outcomes, sleep);
  // the clearest one of each kind per symptom, so the same thing isn't said twice
  const first = (list) => list.filter((l, i) => list.findIndex(x => x.symptom === l.symptom) === i);
  // quiet minutes count from the first day they were used
  const quiet = new Set(S.data.calmlogs.map(c => c.date)), firstQuiet = Array.from(quiet).sort()[0] || '9';
  const calm = BodyStats.goesWith(st.logs.map(d => ({ symptoms: d.symptoms, factors: d.date < firstQuiet ? null : quiet.has(d.date) ? ['calm'] : [] })), outcomes, ['calm']);
  return first(acts).concat(first(nights), calm).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0, 4);
}

function renderSymptomInsights(box, since) {
  const st = symptomStats(since);
  if (!st.list.length) {
    box.innerHTML = '<p class="note">Tap <b>Log</b> next to “How\'s your body?” on Home. After a few days you\'ll see what comes up most and what goes along with it.</p>';
    return;
  }
  const days = Array.from({ length: 30 }, (_, i) => addDays(todayStr(), i - 29)).filter(d => d >= since);
  const strip = (s) => `<span class="sym-strip">${days.map(d => { const l = dayLog(d), on = l && l.symptoms.includes(s.id); return `<i class="${on ? 'l' + (levelOf(l, s) || 2) : l && (l.fine || l.symptoms.length) ? 'no' : ''}" title="${fmtShort(d)}${on ? ': ' + esc(s.name) + (levelOf(l, s) ? ', ' + LEVELS[levelOf(l, s)] : '') : ''}"></i>`; }).join('')}</span>`;
  const links = symptomLinks(st);
  const nameOf = (id) => { const x = id === 'calm' ? { emoji: '🌿', name: 'Quiet time' } : activityById(id) || symptomById(id); return x ? `${esc(x.emoji)} ${esc(x.name)}` : ''; };
  box.innerHTML = `<p class="note" style="margin-top:0">Logged on ${plural(st.days, 'day')}. The squares are the last ${days.length} days; a fuller color means stronger.</p>` +
    st.list.slice(0, 8).map(x => `<div class="sym-line"><span class="lbl">${esc(x.s.emoji)} ${esc(x.s.name)}</span>${strip(x.s)}<span class="note">${plural(x.n, 'day')}${x.diff == null ? '' : x.diff >= 0.3 ? ' · better mood' : x.diff <= -0.3 ? ' · lower mood' : ''}</span></div>`).join('') +
    `<h3>What goes along with it</h3>` + (links.length ? links.map(l => `<p class="sym-link"><b>${nameOf(l.symptom)}</b> came up ${l.gap > 0 ? 'more' : 'less'} with <b>${nameOf(l.factor)}</b>: ${l.withHits} of ${l.withDays} days, and ${l.otherHits} of ${l.otherDays} other days.</p>`).join('') + '<p class="note">These are hints, not proof that one causes the other.</p>'
      : '<p class="note">Nothing clear yet. It compares your symptoms with your sleep and with the activities on your entries, and needs a couple of weeks of both.</p>');
}

// for Claude (only when the person turned it on)
function symptomsForAi(date) {
  if (!S.data.settings.symptomsInAi) return '';
  const log = dayLog(date);
  return daySymptoms(date).map(s => s.name + (levelOf(log, s) ? ' (' + LEVELS[levelOf(log, s)] + ')' : '')).join(', ');
}

// ---------- settings ----------
function renderSymptomSettings(body) {
  const s = S.data.settings;
  const card = h(`<div class="card" id="symCard" style="margin-top:16px"><h3 style="margin-top:0">🩺 Symptoms</h3>
    <p class="note">These show when you log how your body feels. Rename, remove or add your own.</p>
    <div class="list-edit" id="syms"></div><button class="btn small" id="addSym" style="margin-top:8px">＋ Add symptom</button>
    <label class="check" style="margin-top:14px"><input type="checkbox" id="symAi" ${s.symptomsInAi ? 'checked' : ''}> Let ${aiName()} see my symptoms when I ask it for reflections or patterns</label>
    <p class="note">Off unless you turn it on. Symptoms are saved inside your journal, so they're locked and backed up along with it.</p></div>`);
  body.appendChild(card);
  const box = $('#syms', card);
  s.symptoms.forEach((x, i) => {
    const r = h(`<div class="item"><input type="text" value="${esc(x.emoji)}" style="width:56px;flex:none;text-align:center" maxlength="4"><input type="text" value="${esc(x.name)}">
      <select style="flex:none;width:auto">${SYMPTOM_GROUPS.map(g => `<option ${g === x.group ? 'selected' : ''}>${g}</option>`).join('')}</select><button class="icon-btn" title="Remove">✕</button></div>`);
    const [ei, ni] = r.querySelectorAll('input');
    ei.oninput = () => { x.emoji = ei.value; save(); };
    ni.oninput = () => { x.name = ni.value; save(); };
    r.querySelector('select').onchange = (ev) => { x.group = ev.target.value; save(); };
    r.querySelector('button').onclick = () => { s.symptoms.splice(i, 1); save(); rerender(); };
    box.appendChild(r);
  });
  $('#addSym', card).onclick = () => { s.symptoms.push({ id: 's-' + uid(), group: 'Mine', emoji: '⭐', name: 'New symptom' }); save(); rerender(); };
  $('#symAi', card).onchange = (ev) => { s.symptomsInAi = ev.target.checked; save(); };
}
