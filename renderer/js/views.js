/* My Journal - home, notebooks, calendar, on this day, favorites, tags, search */
'use strict';

function greeting() {
  const hr = new Date().getHours();
  const name = S.data.settings.name ? ', ' + esc(S.data.settings.name) : '';
  return (hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening') + name;
}

function bookEl(nb) {
  const cs = coverStyle(nb);
  const count = S.data.entries.filter(e => e.notebookId === nb.id).length;
  const el = h(`<div class="book"><div class="book-cover ${cs.cls}" style="${cs.style}"><span class="emoji">${nb.icon || ''}</span><div class="label">${esc(nb.name)}</div></div>
    <div class="book-meta">${plural(count, 'entry').replace('entrys', 'entries')}</div></div>`);
  el.onclick = () => go({ name: 'notebook', id: nb.id });
  return el;
}

function renderHome(main) {
  const st = streaks();
  const hr = new Date().getHours();
  const daily = S.data.notebooks.find(n => n.routine && /morning/i.test(n.routine.name));
  const nightly = S.data.notebooks.find(n => n.routine && /(evening|night)/i.test(n.routine.name));
  const routineNb = hr < 15 ? daily : nightly;
  const otd = onThisDayEntries();
  const page = h(`<div class="page">
    <div class="hero">
      <div><h1>${greeting()}</h1><p class="sub">${fmtLong(todayStr())}</p></div>
      <div class="row">
        <span class="stat-pill">🔥 <b>${st.current}</b> day streak</span>
        <span class="stat-pill">📝 <b>${S.data.entries.length}</b> entries</span>
      </div>
    </div>
    <div class="grid cols-3" id="quick"></div>
    <div id="homeAsk"></div>
    <div id="homeWeek"></div>
    <h2>Your notebooks</h2>
    <div class="shelf" id="shelf"></div>
    <div id="otd"></div>
    <h2>Recent entries</h2>
    <div id="recent"></div>
  </div>`);
  main.appendChild(page);
  const quick = $('#quick');
  if (routineNb) {
    const c = h(`<div class="card quick-card"><div class="big">${hr < 15 ? '🌅' : '🌙'}</div><div><b>${esc(routineNb.routine.name)}</b><p class="note">${routineNb.routine.questions.length} short questions, about 5 minutes</p></div><button class="btn primary">Start</button></div>`);
    c.querySelector('button').onclick = () => startRoutine(routineNb.id);
    quick.appendChild(c);
  }
  const grat = S.data.notebooks.find(n => /gratitude/i.test(n.name)) || S.data.notebooks[0];
  if (grat) {
    const c = h(`<div class="card quick-card"><div class="big">${grat.icon || '🙏'}</div><div><b>Quick ${esc(grat.name.replace(/journal/i, '').trim() || grat.name)}</b><p class="note">Jot down what you're thankful for</p></div><button class="btn">Write</button></div>`);
    c.querySelector('button').onclick = () => newEntry(grat.id);
    quick.appendChild(c);
  }
  const talk = h(`<div class="card quick-card"><div class="big">📞</div><div><b>Talk it out</b><p class="note">A short voice call with ${esc(callPersona().name.toLowerCase())}. It writes the entry for you.</p></div><button class="btn">Call</button></div>`);
  talk.querySelector('button').onclick = () => pickNotebookThen(startCall);
  quick.appendChild(talk);
  quick.appendChild(calmCard());
  const todaySyms = daySymptoms(todayStr());
  const bodyDone = bodyLogged(todayStr());
  const cb = h(`<div class="card quick-card"><div class="big">🩺</div><div><b>${bodyDone ? 'Body logged today' : 'How\'s your body?'}</b><p class="note">${todaySyms.length ? esc(todaySyms.slice(0, 3).map(s => s.name).join(', ')) + (todaySyms.length > 3 ? '…' : '') : bodyDone ? 'Feeling fine' : 'A few taps, or just “Feeling fine”'}</p></div><button class="btn">${bodyDone ? 'Edit' : 'Log'}</button></div>`);
  cb.querySelector('button').onclick = () => openBodyLog(todayStr(), () => go({ name: 'home' }));
  quick.appendChild(cb);
  const c3 = h(`<div class="card quick-card"><div class="big">${st.wroteToday ? '✅' : '✍️'}</div><div><b>${st.wroteToday ? 'You wrote today!' : 'Nothing yet today'}</b><p class="note">${st.wroteToday ? 'Keep your streak going tomorrow.' : 'A few lines keeps your streak alive.'}</p></div><button class="btn">New entry</button></div>`);
  c3.querySelector('button').onclick = () => pickNotebookThen(newEntry);
  quick.appendChild(c3);
  if (quick.children.length === 4) quick.className = 'grid cols-2';
  if (quick.children.length === 5) quick.className = 'grid cols-3 quick-5';

  $('#homeAsk').appendChild(askBar());
  const week = weekCard();
  if (week) $('#homeWeek').appendChild(week);

  const shelf = $('#shelf');
  S.data.notebooks.forEach(nb => shelf.appendChild(bookEl(nb)));
  const add = h('<div class="book add"><div class="book-cover">＋ New notebook</div></div>');
  add.onclick = () => editNotebook(null);
  shelf.appendChild(add);

  if (otd.length) {
    const o = $('#otd');
    o.appendChild(h('<h2>🕰️ On this day</h2>'));
    o.appendChild(entryList(otd.slice(0, 3).map(x => x.e), {}));
  }
  $('#recent').appendChild(entryList(sortEntries(S.data.entries).slice(0, 8), { empty: 'Your entries will show up here. Pick a notebook above to start writing!', emptyIcon: '🌱' }));
}

function pickNotebookThen(fn) {
  if (S.data.notebooks.length === 1) { fn(S.data.notebooks[0].id); return; }
  modal(`<h2>Which notebook?</h2><div class="shelf" id="pickShelf" style="grid-template-columns:repeat(auto-fill,minmax(120px,1fr))"></div><div class="modal-actions"><button class="btn" data-close>Cancel</button></div>`, {
    onOpen: (card, close) => {
      S.data.notebooks.forEach(nb => { const b = bookEl(nb); b.onclick = () => { close(); fn(nb.id); }; $('#pickShelf', card).appendChild(b); });
    }
  });
}

function renderNotebook(main, id) {
  const nb = nbById(id);
  if (!nb) { go({ name: 'home' }); return; }
  const cs = coverStyle(nb);
  const list = entriesOf(nb.id);
  const page = h(`<div class="page">
    <div class="nb-header ${cs.cls}" style="${cs.style}">
      <div style="font-size:40px">${nb.icon || ''}</div>
      <h1>${esc(nb.name)}</h1>
      <p style="margin:0 0 14px;opacity:.95">${plural(list.length, 'entry').replace('entrys', 'entries')}${list.length ? ' · last on ' + fmtShort(list[0].date) : ''}</p>
      <div class="row">
        <button class="btn primary" id="nbNewBtn">✍️ New entry</button>
        <button class="btn" id="callBtn">📞 Talk it out</button>
        ${nb.routine && nb.routine.questions.length ? `<button class="btn" id="routineBtn">🧭 ${esc(nb.routine.name)}</button>` : ''}
        <span class="spacer"></span>
        <button class="btn" id="pdfBtn">📄 Save as PDF</button>
        <button class="btn" id="editBtn">🎨 Customize</button>
      </div>
    </div>
    <div id="list"></div>
  </div>`);
  main.appendChild(page);
  $("#nbNewBtn", page).onclick = () => newEntry(nb.id);
  $('#callBtn').onclick = () => startCall(nb.id);
  if ($('#routineBtn')) $('#routineBtn').onclick = () => startRoutine(nb.id);
  $('#editBtn').onclick = () => editNotebook(nb.id);
  $('#pdfBtn').onclick = () => pdfRangeDialog(list, nb.name);
  $('#list').appendChild(entryList(list, { showNb: false, empty: `No entries in ${esc(nb.name)} yet. Tap “New entry” to begin.`, emptyIcon: nb.icon || '📝' }));
}

// ---------- calendar ----------
function renderCalendar(main) {
  const v = S.view;
  const base = v.month ? parseDate(v.month + '-01') : new Date();
  const y = base.getFullYear(), m = base.getMonth();
  const first = new Date(y, m, 1);
  const start = new Date(y, m, 1 - first.getDay());
  const byDay = {};
  for (const e of S.data.entries) (byDay[e.date] = byDay[e.date] || []).push(e);
  const sel = v.day || todayStr();
  const page = h(`<div class="page">
    <div class="hero"><div><h1>${MONTHS[m]} ${y}</h1><p class="sub">Tap a day to see or add entries</p></div>
      <div class="row"><button class="btn" id="prevM">‹</button><button class="btn" id="todayM">Today</button><button class="btn" id="nextM">›</button></div></div>
    <div class="cal" id="cal">${DOW.map(d => `<div class="dow">${d}</div>`).join('')}</div>
    <h2 id="dayTitle"></h2><div id="dayList"></div>
  </div>`);
  main.appendChild(page);
  const cal = $('#cal');
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const ds = dateStr(d);
    const list = byDay[ds] || [];
    const moods = list.filter(e => e.mood).map(e => e.mood);
    const avg = moods.length ? Math.round(moods.reduce((a, b) => a + b, 0) / moods.length) : null;
    const cell = h(`<div class="day ${d.getMonth() !== m ? 'other' : ''} ${ds === todayStr() ? 'today' : ''} ${ds === sel ? 'selected' : ''}">
      <span class="num">${d.getDate()}</span>${avg ? `<span class="mood">${moodOf(avg).e}</span>` : ''}${daySymptoms(ds).length ? `<span class="sym-mark" title="${esc(daySymptoms(ds).map(s => s.name).join(', '))}">🩺</span>` : ''}
      <div class="dots">${list.map(e => `<i style="background:${notebookColor(nbById(e.notebookId))}" title="${esc((nbById(e.notebookId) || {}).name || '')}"></i>`).join('')}</div></div>`);
    cell.onclick = () => go({ name: 'calendar', month: `${y}-${pad(m + 1)}`, day: ds });
    cal.appendChild(cell);
  }
  $('#prevM').onclick = () => go({ name: 'calendar', month: dateStr(new Date(y, m - 1, 1)).slice(0, 7) });
  $('#nextM').onclick = () => go({ name: 'calendar', month: dateStr(new Date(y, m + 1, 1)).slice(0, 7) });
  $('#todayM').onclick = () => go({ name: 'calendar' });
  $('#dayTitle').innerHTML = `${fmtLong(sel)} <button class="btn small" id="addDay">＋ Add entry for this day</button> <button class="btn small" id="logDay">🩺 Log symptoms</button>`;
  $('#addDay').onclick = () => pickNotebookThen((nbId) => newEntry(nbId, { date: sel }));
  $('#logDay').onclick = () => openBodyLog(sel, () => go(Object.assign({}, S.view)));
  const symRow = symptomSummary(sel);
  if (symRow) $('#dayList').appendChild(h(`<div class="card sym-day"><div class="chips">${symRow}</div>${(dayLog(sel) || {}).note ? `<p class="note" style="margin:8px 0 0">${esc(dayLog(sel).note)}</p>` : ''}</div>`));
  $('#dayList').appendChild(entryList(sortEntries(byDay[sel] || []), { empty: 'No entries on this day.', emptyIcon: '📅' }));
}

// ---------- on this day ----------
function onThisDayEntries() {
  const t = new Date();
  const out = [];
  for (const e of S.data.entries) {
    const d = parseDate(e.date);
    if (e.date === todayStr()) continue;
    if (d.getMonth() === t.getMonth() && d.getDate() === t.getDate()) out.push({ e, label: plural(t.getFullYear() - d.getFullYear(), 'year') + ' ago' });
    else if (d.getDate() === t.getDate() && (t.getFullYear() * 12 + t.getMonth()) - (d.getFullYear() * 12 + d.getMonth()) <= 6) {
      const n = (t.getFullYear() * 12 + t.getMonth()) - (d.getFullYear() * 12 + d.getMonth());
      out.push({ e, label: plural(n, 'month') + ' ago' });
    } else if (e.date === addDays(todayStr(), -7)) out.push({ e, label: '1 week ago' });
  }
  return out.sort((a, b) => a.e.date.localeCompare(b.e.date));
}

function renderOnThisDay(main) {
  const list = onThisDayEntries();
  const page = h(`<div class="page"><h1>🕰️ On this day</h1><p class="sub">Look back at what you wrote on ${MONTHS[new Date().getMonth()]} ${new Date().getDate()} in past years, past months and last week.</p><div id="otdList"></div></div>`);
  main.appendChild(page);
  const box = $('#otdList');
  if (!list.length) { box.appendChild(h('<div class="empty"><div class="big">🌱</div>Nothing from this day yet. Keep writing, and your memories will show up here.</div>')); return; }
  const groups = {};
  list.forEach(x => (groups[x.label] = groups[x.label] || []).push(x.e));
  for (const [label, es] of Object.entries(groups)) { box.appendChild(h(`<h2>${label}</h2>`)); box.appendChild(entryList(es)); }
}

// ---------- favorites & tags ----------
function renderFavorites(main) {
  main.appendChild(h('<div class="page"><h1>⭐ Favorites</h1><p class="sub">Entries you starred. Tap ☆ on any entry to add it here.</p><div id="favList"></div></div>'));
  $('#favList').appendChild(entryList(sortEntries(S.data.entries.filter(e => e.favorite)), { empty: 'No favorites yet.', emptyIcon: '⭐' }));
}

function renderTagsView(main) {
  const counts = {};
  S.data.entries.forEach(e => (e.tags || []).forEach(t => counts[t] = (counts[t] || 0) + 1));
  const tags = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const sel = S.view.tag;
  main.appendChild(h(`<div class="page"><h1>🏷️ Tags</h1><p class="sub">Add tags at the bottom of any entry, like #family or #work.</p>
    <div id="tagCloud" style="margin-bottom:16px">${tags.map(([t, n]) => `<button class="tag ${t === sel ? 'on' : ''}" data-t="${esc(t)}" style="font-size:${Math.min(20, 12 + n)}px">#${esc(t)} <small>${n}</small></button>`).join('') || '<div class="empty"><div class="big">🏷️</div>No tags yet.</div>'}</div><div id="tagList"></div></div>`));
  $$('#tagCloud .tag').forEach(b => b.onclick = () => go({ name: 'tags', tag: b.dataset.t }));
  if (sel) { $('#tagList').appendChild(h(`<h2>#${esc(sel)}</h2>`)); $('#tagList').appendChild(entryList(sortEntries(S.data.entries.filter(e => (e.tags || []).includes(sel))))); }
}

// ---------- search ----------
function renderSearch(main) {
  const q = (S.view.q || '').trim();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const fNb = S.view.nb || '', fMood = Number(S.view.mood || 0), fAct = S.view.act || '';
  let res = S.data.entries.filter(e => {
    if (fNb && e.notebookId !== fNb) return false;
    if (fMood && e.mood !== fMood) return false;
    if (fAct && !e.activities.includes(fAct)) return false;
    const hay = [e.title, e.text, (e.tags || []).join(' '), e.place || ''].join(' ').toLowerCase();
    return words.every(w => hay.includes(w.replace(/^#/, '')));
  });
  res = sortEntries(res);
  const page = h(`<div class="page"><h1>🔎 ${q ? `Results for “${esc(q)}”` : 'Search'}</h1>
    <div class="row" style="margin-bottom:16px">
      <select id="fNb"><option value="">All notebooks</option>${S.data.notebooks.map(n => `<option value="${n.id}" ${n.id === fNb ? 'selected' : ''}>${esc(n.icon + ' ' + n.name)}</option>`).join('')}</select>
      <select id="fMood"><option value="">Any mood</option>${MOODS.map(m => `<option value="${m.v}" ${m.v === fMood ? 'selected' : ''}>${m.e} ${m.label}</option>`).join('')}</select>
      <select id="fAct"><option value="">Any activity</option>${S.data.settings.activities.map(a => `<option value="${a.id}" ${a.id === fAct ? 'selected' : ''}>${a.emoji} ${esc(a.name)}</option>`).join('')}</select>
      <span class="note">${plural(res.length, 'result')}</span>
    </div><div id="results"></div></div>`);
  main.appendChild(page);
  const upd = () => go({ name: 'search', q, nb: $('#fNb').value, mood: $('#fMood').value, act: $('#fAct').value });
  ['fNb', 'fMood', 'fAct'].forEach(id => $('#' + id).onchange = upd);
  const box = $('#results');
  const snippetFor = (e) => {
    if (!words.length) return null;
    const t = e.text || '', lo = t.toLowerCase();
    const i = Math.max(0, lo.indexOf(words[0]) - 60);
    let s = esc((i > 0 ? '…' : '') + t.slice(i, i + 220));
    for (const w of words) s = s.replace(new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<mark>$1</mark>');
    return s;
  };
  box.appendChild(entryList(res, { snippetFor, empty: 'Nothing matched. Try fewer or different words.', emptyIcon: '🔎' }));
  // apply snippets
  $$('.entry-card', box).forEach((card, i) => { const s = snippetFor(res[i]); if (s) card.querySelector('.entry-body p').innerHTML = s; });
}

// ---------- notebook editor ----------
function editNotebook(id) {
  const isNew = !id;
  const nb = isNew ? { id: uid(), name: '', icon: '📔', cover: { type: 'preset', value: 'lilac' }, prompts: [], template: '', routine: null, createdAt: new Date().toISOString() }
    : JSON.parse(JSON.stringify(nbById(id)));
  const draw = (card, close) => {
    const cs = coverStyle(nb);
    card.innerHTML = `<h2>${isNew ? 'New notebook' : 'Customize notebook'}</h2>
      <div class="row" style="align-items:flex-start;gap:20px">
        <div class="book" style="width:140px;pointer-events:none"><div class="book-cover ${cs.cls}" style="${cs.style}"><span class="emoji">${nb.icon}</span><div class="label">${esc(nb.name || 'My notebook')}</div></div></div>
        <div style="flex:1;min-width:260px">
          <label class="field">Name<input type="text" id="nbName" value="${esc(nb.name)}" placeholder="e.g. Prayer Journal, Travel, Dreams"></label>
          <label class="field">Icon</label><div class="emoji-grid" id="icons">${NB_ICONS.map(i => `<button class="${i === nb.icon ? 'on' : ''}" data-i="${i}">${i}</button>`).join('')}</div>
        </div>
      </div>
      <h3>Cover</h3>
      <div class="cover-grid" id="covers">${Object.keys(COVERS).map(k => `<div class="cover-opt cover-${k} ${nb.cover.type === 'preset' && nb.cover.value === k ? 'on' : ''}" data-k="${k}" title="${k}"></div>`).join('')}
        ${nb.cover.type === 'image' ? `<div class="cover-opt on" style="background-image:url('${imgUrl(nb.cover.value)}')"></div>` : ''}
        <div class="cover-opt upload" id="upCover" title="Use your own photo">📷</div></div>
      <h3>Writing prompts</h3><p class="note">One of these shows up when you start a new entry. Add your own!</p>
      <div class="list-edit" id="prompts"></div><button class="btn small" id="addPrompt" style="margin-top:6px">＋ Add prompt</button>
      <h3>Template</h3><p class="note">Every new entry in this notebook starts with this text. Leave it empty for a blank page.</p>
      <div class="paper" style="min-height:auto;padding:14px 18px"><div class="body-edit" id="tplEdit" contenteditable="true" style="min-height:80px" data-placeholder="(blank page)"></div></div>
      <h3>Guided routine</h3><p class="note">A short set of questions, one at a time, like a morning or evening check-in.</p>
      <label class="check"><input type="checkbox" id="hasRoutine" ${nb.routine ? 'checked' : ''}> Use a guided routine in this notebook</label>
      <div id="routineBox" class="${nb.routine ? '' : 'hidden'}"><label class="field">Routine name<input type="text" id="rName" value="${esc(nb.routine ? nb.routine.name : 'My routine')}"></label>
        <div class="list-edit" id="rQs"></div><button class="btn small" id="addQ" style="margin-top:6px">＋ Add question</button>
        <label class="field" style="margin-top:10px">Closing words (optional, like a prayer or intention)<textarea id="rClose" rows="3">${esc(nb.routine && nb.routine.closing || '')}</textarea></label></div>
      <div class="modal-actions">${!isNew ? '<button class="btn danger" id="delNb">Delete notebook</button><span class="spacer"></span>' : ''}<button class="btn" data-close>Cancel</button><button class="btn primary" id="saveNb">${isNew ? 'Create notebook' : 'Save'}</button></div>`;
    $$('[data-close]', card).forEach(b => b.onclick = close);
    $('#tplEdit', card).innerHTML = nb.template || '';
    const keep = () => {
      nb.name = $('#nbName', card).value;
      nb.template = $('#tplEdit', card).innerHTML.replace(/^<br>$/, '');
      nb.prompts = $$('#prompts input', card).map(i => i.value.trim()).filter(Boolean);
      if ($('#hasRoutine', card).checked) nb.routine = { name: $('#rName', card).value.trim() || 'My routine', questions: $$('#rQs input', card).map(i => i.value.trim()).filter(Boolean), closing: $('#rClose', card).value.trim() };
      else nb.routine = null;
    };
    const listEdit = (box, items, ph) => {
      box.innerHTML = '';
      items.forEach((p) => {
        const row = h(`<div class="item"><input type="text" value="${esc(p)}" placeholder="${ph}"><button class="icon-btn" title="Remove">✕</button></div>`);
        row.querySelector('button').onclick = () => row.remove();
        box.appendChild(row);
      });
    };
    listEdit($('#prompts', card), nb.prompts, 'A question to inspire you');
    listEdit($('#rQs', card), nb.routine ? nb.routine.questions : ['How are you feeling?'], 'A routine question');
    $('#addPrompt', card).onclick = () => { keep(); nb.prompts.push(''); listEdit($('#prompts', card), nb.prompts, 'A question to inspire you'); $$('#prompts input', card).pop().focus(); };
    $('#addQ', card).onclick = () => { const row = h('<div class="item"><input type="text" placeholder="A routine question"><button class="icon-btn">✕</button></div>'); row.querySelector('button').onclick = () => row.remove(); $('#rQs', card).appendChild(row); row.querySelector('input').focus(); };
    $('#hasRoutine', card).onchange = (ev) => $('#routineBox', card).classList.toggle('hidden', !ev.target.checked);
    $('#nbName', card).oninput = (ev) => { $('.label', card).textContent = ev.target.value || 'My notebook'; };
    $$('#icons button', card).forEach(b => b.onclick = () => { keep(); nb.icon = b.dataset.i; draw(card, close); });
    $$('#covers .cover-opt[data-k]', card).forEach(c => c.onclick = () => { keep(); nb.cover = { type: 'preset', value: c.dataset.k }; draw(card, close); });
    $('#upCover', card).onclick = async () => { keep(); const f = await window.api.pickImages(false); if (f.length) { nb.cover = { type: 'image', value: f[0] }; draw(card, close); } };
    $('#saveNb', card).onclick = () => {
      keep();
      if (!nb.name.trim()) { toast('Please give your notebook a name'); return; }
      nb.name = nb.name.trim();
      if (isNew) S.data.notebooks.push(nb);
      else S.data.notebooks[S.data.notebooks.findIndex(n => n.id === nb.id)] = nb;
      // keep reminder labels in step with notebook names
      (S.data.settings.reminders || []).forEach(r => { if (r.notebookId === nb.id) r.label = nb.name; });
      save(); close(); renderSidebar(); go({ name: 'notebook', id: nb.id });
    };
    if ($('#delNb', card)) $('#delNb', card).onclick = async () => {
      const n = S.data.entries.filter(e => e.notebookId === nb.id).length;
      close();
      if (await confirmBox(`Delete “${nb.name}”?`, `This deletes the notebook and its <b>${plural(n, 'entry').replace('entrys', 'entries')}</b>. This cannot be undone (unless you restore a backup).`, 'Delete notebook', true)) {
        S.data.notebooks = S.data.notebooks.filter(x => x.id !== nb.id);
        S.data.entries = S.data.entries.filter(e => e.notebookId !== nb.id);
        S.data.settings.reminders = (S.data.settings.reminders || []).filter(r => r.notebookId !== nb.id);
        save(true); renderSidebar(); go({ name: 'home' });
      }
    };
  };
  modal('', { onOpen: draw, wide: true });
}
