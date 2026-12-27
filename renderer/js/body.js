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

// ---------- the log sheet ----------
function openBodyLog(date, after) {
  date = date || todayStr();
  const log = dayLogFor(date);
  const draw = () => {
    const list = S.data.settings.symptoms;
    const groups = SYMPTOM_GROUPS.filter(g => list.some(s => s.group === g));
    return `<h2 style="margin-top:0">🩺 How's your body?</h2>
      <p class="sub" style="margin-top:-6px">${date === todayStr() ? 'Today, ' : ''}${fmtLong(date)}</p>
      <div class="sym-groups">${groups.map(g => `<div class="sym-group"><div class="sym-label">${g === 'Mine' ? 'My own' : g}</div><div class="chips">${
        list.filter(s => s.group === g).map(s => `<button class="chip sym ${log.symptoms.includes(s.id) ? 'on' : ''}" data-s="${s.id}">${esc(s.emoji)} ${esc(s.name)}</button>`).join('')}</div></div>`).join('')}</div>
      <div class="row" style="margin-top:10px"><input type="text" id="symNew" placeholder="Add your own (for example: Migraine)" style="flex:1"><button class="btn small" id="symAdd">＋ Add</button></div>
      <label class="field" style="margin-top:12px">Notes for today<textarea id="symNote" rows="2" placeholder="Anything else you noticed?">${esc(log.note || '')}</textarea></label>
      <div class="row" style="justify-content:flex-end;margin-top:8px"><button class="btn primary" id="symDone">Done</button></div>`;
  };
  modal(draw(), {
    onOpen: (card, close) => {
      const wire = () => {
        $$('.sym', card).forEach(b => b.onclick = () => {
          const id = b.dataset.s, i = log.symptoms.indexOf(id);
          if (i >= 0) log.symptoms.splice(i, 1); else log.symptoms.push(id);
          b.classList.toggle('on', i < 0);
          save();
        });
        const add = () => {
          const name = $('#symNew', card).value.trim();
          if (!name) return;
          let s = S.data.settings.symptoms.find(x => x.name.toLowerCase() === name.toLowerCase());
          if (!s) { s = { id: 's-' + uid(), group: 'Mine', emoji: '⭐', name }; S.data.settings.symptoms.push(s); }
          if (!log.symptoms.includes(s.id)) log.symptoms.push(s.id);
          save();
          card.innerHTML = draw(); wire();
        };
        $('#symAdd', card).onclick = add;
        $('#symNew', card).onkeydown = (ev) => { if (ev.key === 'Enter') add(); };
        $('#symNote', card).oninput = (ev) => { log.note = ev.target.value; save(); };
        $('#symDone', card).onclick = () => { close(); if (after) after(); };
      };
      wire();
    }
  });
}

// small row of today's symptoms, used on Home and the calendar day panel
function symptomSummary(date) {
  const list = daySymptoms(date);
  return list.length ? list.map(s => `<span class="chip on small">${esc(s.emoji)} ${esc(s.name)}</span>`).join(' ') : '';
}

// ---------- insights ----------
function symptomStats(since) {
  const logs = S.data.daylogs.filter(d => d.date >= since && d.symptoms.length);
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
  return { days: logs.length, list };
}

function renderSymptomInsights(box, since) {
  const st = symptomStats(since);
  if (!st.list.length) {
    box.innerHTML = '<p class="note">Tap <b>🩺 Log symptoms</b> on Home or in the calendar. After a few days you\'ll see what comes up most and how it goes with your mood.</p>';
    return;
  }
  const max = Math.max(...st.list.map(x => x.n));
  box.innerHTML = `<p class="note" style="margin-top:0">Logged on ${plural(st.days, 'day')}.</p>` + st.list.slice(0, 10).map(x => `<div class="bar-row"><span class="lbl">${esc(x.s.emoji)} ${esc(x.s.name)}</span>
    <span class="bar" style="width:${(x.n / max) * 55}%;background:var(--accent)"></span><span class="note">${x.n}×${x.diff == null ? '' : ` · ${x.diff >= 0.05 ? '▲ better' : x.diff <= -0.05 ? '▼ lower' : 'same'} mood`}</span></div>`).join('');
}

// for Claude (only when the person turned it on)
function symptomsForAi(date) {
  if (!S.data.settings.symptomsInAi) return '';
  return daySymptoms(date).map(s => s.name).join(', ');
}

// ---------- settings ----------
function renderSymptomSettings(body) {
  const s = S.data.settings;
  const card = h(`<div class="card" style="margin-top:16px"><h3 style="margin-top:0">🩺 Symptoms</h3>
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
