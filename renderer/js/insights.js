/* My Journal - mood & stats, patterns with Claude, year in review */
'use strict';

function moodLineSvg(points, w = 900, hgt = 220) {
  // points: [{label, v|null}]
  const n = points.length, padL = 36, padB = 26, padT = 10;
  const x = (i) => padL + (i * (w - padL - 10)) / Math.max(1, n - 1);
  const y = (v) => padT + ((5 - v) * (hgt - padT - padB)) / 4;
  let path = '', dots = '';
  let started = false;
  points.forEach((p, i) => {
    if (p.v == null) return;
    path += (started ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.v).toFixed(1) + ' ';
    started = true;
    dots += `<circle cx="${x(i)}" cy="${y(p.v)}" r="5" fill="${moodOf(Math.round(p.v)).color}" stroke="var(--panel)" stroke-width="2"><title>${p.label}: ${moodOf(Math.round(p.v)).label}</title></circle>`;
  });
  const grid = [1, 2, 3, 4, 5].map(v => `<line x1="${padL}" x2="${w - 10}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-dasharray="3 4"/><text x="4" y="${y(v) + 6}" font-size="16">${moodOf(v).e}</text>`).join('');
  const labels = points.map((p, i) => ((i % Math.ceil(n / 8) === 0 && (n - 1 - i) >= Math.ceil(n / 8) / 2) || i === n - 1) ? `<text x="${x(i)}" y="${hgt - 6}" font-size="11" text-anchor="middle" fill="var(--muted)">${p.short}</text>` : '').join('');
  return `<svg class="chart" viewBox="0 0 ${w} ${hgt}" preserveAspectRatio="none">${grid}<path d="${path}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>${dots}${labels}</svg>`;
}

function dayMoods(list) {
  const m = {};
  list.forEach(e => { if (e.mood) (m[e.date] = m[e.date] || []).push(e.mood); });
  const avg = {};
  for (const [d, a] of Object.entries(m)) avg[d] = a.reduce((x, y) => x + y, 0) / a.length;
  return avg;
}

function activityEffects(list) {
  const withMood = list.filter(e => e.mood);
  if (withMood.length < 3) return [];
  const overall = withMood.reduce((a, e) => a + e.mood, 0) / withMood.length;
  const out = [];
  for (const a of S.data.settings.activities) {
    const es = withMood.filter(e => e.activities.includes(a.id));
    if (es.length < 2) continue;
    const avg = es.reduce((x, e) => x + e.mood, 0) / es.length;
    out.push({ a, n: es.length, avg, diff: avg - overall });
  }
  return out.sort((x, y) => y.diff - x.diff);
}

function renderInsights(main) {
  const range = S.view.range || 30;
  const since = range === 'all' ? '0000' : addDays(todayStr(), -(range - 1));
  const list = S.data.entries.filter(e => e.date >= since);
  const st = streaks();
  const words = list.reduce((a, e) => a + wordCount(e.text), 0);
  const photos = list.reduce((a, e) => a + allImages(e.html).length, 0);
  const daysWritten = daySet(list).size;
  const page = h(`<div class="page">
    <div class="hero"><div><h1>📈 Mood & stats</h1><p class="sub">See how you've been feeling and what helps.</p></div>
      <div class="row">${[7, 30, 90, 365, 'all'].map(r => `<button class="btn small ${r === range ? 'primary' : ''}" data-r="${r}">${r === 'all' ? 'All time' : r === 365 ? 'Year' : r + ' days'}</button>`).join('')}</div></div>
    <div class="grid cols-4">
      <div class="card"><div class="big-num">🔥 ${st.current}</div><div class="stat-label">day streak now</div></div>
      <div class="card"><div class="big-num">🏆 ${st.best}</div><div class="stat-label">best streak ever</div></div>
      <div class="card"><div class="big-num">${list.length}</div><div class="stat-label">entries · ${daysWritten} days</div></div>
      <div class="card"><div class="big-num">${words.toLocaleString()}</div><div class="stat-label">words · ${photos} photos</div></div>
    </div>
    <h2>Your mood over time</h2><div class="card" id="moodChart"></div>
    <div class="grid cols-2" style="margin-top:16px">
      <div class="card"><h3 style="margin-top:0">How you felt</h3><div id="moodDist"></div></div>
      <div class="card"><h3 style="margin-top:0">What affects your mood</h3><div id="actFx"></div></div>
    </div>
    <div class="card" style="margin-top:16px"><h3 style="margin-top:0">🩺 Symptoms</h3><div id="symFx"></div></div>
    <div class="grid cols-2" style="margin-top:16px">
      <div class="card"><h3 style="margin-top:0">Entries by notebook</h3><div id="byNb"></div></div>
      <div class="card"><h3 style="margin-top:0">Your writing days (last year)</h3><div id="heat" class="heat"></div><p class="note">Darker squares mean more writing that day.</p></div>
    </div>
    <h2>✨ Patterns with ${aiName()}</h2>
    <div class="card"><p>${aiName()} can read your entries from this time range and tell you what keeps coming up, what lifts your mood and what drains it.</p>
      <div id="patternOut"></div><button class="btn primary" id="patternBtn">✨ Find my patterns</button>
      <p class="note">Your entries are sent to ${aiName()} only when you press this button.</p></div>
  </div>`);
  main.appendChild(page);
  $$('[data-r]').forEach(b => b.onclick = () => go({ name: 'insights', range: b.dataset.r === 'all' ? 'all' : Number(b.dataset.r) }));

  // chart
  const avg = dayMoods(list);
  const span = range === 'all' ? Math.max(30, Math.min(365, Object.keys(avg).length ? Math.ceil((Date.now() - parseDate(Object.keys(avg).sort()[0])) / 864e5) + 1 : 30)) : range;
  let pts = [];
  if (span <= 90) {
    for (let i = span - 1; i >= 0; i--) { const d = addDays(todayStr(), -i); pts.push({ label: fmtShort(d), short: parseDate(d).getDate() + ' ' + MONTHS[parseDate(d).getMonth()].slice(0, 3), v: avg[d] == null ? null : avg[d] }); }
  } else {
    // weekly averages
    for (let i = Math.ceil(span / 7) - 1; i >= 0; i--) {
      const end = addDays(todayStr(), -i * 7); const vals = [];
      for (let k = 0; k < 7; k++) { const d = addDays(end, -k); if (avg[d] != null) vals.push(avg[d]); }
      pts.push({ label: 'Week of ' + fmtShort(addDays(end, -6)), short: MONTHS[parseDate(end).getMonth()].slice(0, 3), v: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null });
    }
  }
  $('#moodChart').innerHTML = pts.some(p => p.v != null) ? moodLineSvg(pts) : '<div class="empty"><div class="big">😊</div>Pick a mood when you write, and your chart will appear here.</div>';

  // distribution
  const md = MOODS.map(m => ({ m, n: list.filter(e => e.mood === m.v).length }));
  const mmax = Math.max(1, ...md.map(x => x.n));
  $('#moodDist').innerHTML = md.slice().reverse().map(x => `<div class="bar-row"><span class="lbl">${x.m.e} ${x.m.label}</span><span class="bar" style="width:${(x.n / mmax) * 60}%;background:${x.m.color}"></span><span class="note">${x.n}</span></div>`).join('');

  // activity effects
  const fx = activityEffects(list);
  $('#actFx').innerHTML = fx.length ? fx.slice(0, 8).map(f => `<div class="bar-row"><span class="lbl">${f.a.emoji} ${esc(f.a.name)}</span>
      <span class="bar" style="width:${Math.min(60, Math.abs(f.diff) * 50 + 2)}%;background:${f.diff >= 0 ? '#8fc49a' : '#a7b6cf'}"></span><span class="note">${f.diff >= 0 ? '▲' : '▼'} ${f.diff >= 0 ? 'better' : 'lower'} mood (${f.n}×)</span></div>`).join('')
    : '<p class="note">Tap the things you did on each entry (like Exercise or Family) and pick a mood. After a few entries, you\'ll see which ones lift you up.</p>';

  renderSymptomInsights($('#symFx'), since);

  // by notebook
  const bn = S.data.notebooks.map(nb => ({ nb, n: list.filter(e => e.notebookId === nb.id).length }));
  const bmax = Math.max(1, ...bn.map(x => x.n));
  $('#byNb').innerHTML = bn.map(x => `<div class="bar-row"><span class="lbl">${x.nb.icon} ${esc(x.nb.name)}</span><span class="bar" style="width:${(x.n / bmax) * 60}%;background:${notebookColor(x.nb)}"></span><span class="note">${x.n}</span></div>`).join('');

  // heat map (always last 52 weeks)
  const counts = {};
  S.data.entries.forEach(e => counts[e.date] = (counts[e.date] || 0) + wordCount(e.text) + 20);
  const heat = $('#heat');
  const startD = parseDate(addDays(todayStr(), -364)); startD.setDate(startD.getDate() - startD.getDay());
  for (let d = new Date(startD); dateStr(d) <= todayStr(); d.setDate(d.getDate() + 1)) {
    const c = counts[dateStr(d)] || 0;
    heat.appendChild(h(`<i class="${c ? c > 300 ? 'l3' : c > 100 ? 'l2' : 'l1' : ''}" title="${fmtShort(dateStr(d))}"></i>`));
  }

  $('#patternBtn').onclick = (ev) => busy(ev.currentTarget, async () => {
    if (!(await aiHasKey())) { claudeSetupNeeded(); return; }
    const pick = sortEntries(list.filter(aiMaySee)).slice(0, 80).reverse();
    if (pick.length < 3) { toast('Write at least 3 entries in this time range first.'); return; }
    const text = await window.api.aiPatterns(aiP({
      range: range === 'all' ? 'all time' : 'the last ' + range + ' days',
      entries: pick.map(e => ({ date: e.date, notebook: (nbById(e.notebookId) || {}).name, mood: e.mood ? moodOf(e.mood).label : '', activities: e.activities.map(id => (activityById(id) || {}).name).filter(Boolean).join(', '), symptoms: symptomsForAi(e.date), text: (e.title ? e.title + '. ' : '') + e.text.slice(0, 1500) }))
    }));
    $('#patternOut').innerHTML = `<div class="card ai-card" style="margin-bottom:12px"><div class="ai-head">✨ ${aiName()}</div><div class="ai-text">${formatAi(text)}</div></div>`;
  });
}

// ---------- year in review ----------
function renderYear(main) {
  const years = Array.from(new Set(S.data.entries.map(e => e.date.slice(0, 4)).concat(String(new Date().getFullYear())))).sort().reverse();
  const year = S.view.year || years[0];
  const list = S.data.entries.filter(e => e.date.startsWith(year));
  const st = streaks(list);
  const words = list.reduce((a, e) => a + wordCount(e.text), 0);
  const photos = list.flatMap(e => allImages(e.html).map(f => ({ f, e })));
  const moodsBy = MONTHS.map((_, i) => { const es = list.filter(e => e.mood && Number(e.date.slice(5, 7)) === i + 1); return es.length ? es.reduce((a, e) => a + e.mood, 0) / es.length : null; });
  const perMonth = MONTHS.map((_, i) => list.filter(e => Number(e.date.slice(5, 7)) === i + 1).length);
  const bestMonth = perMonth.indexOf(Math.max(...perMonth));
  const actCount = {};
  list.forEach(e => e.activities.forEach(a => actCount[a] = (actCount[a] || 0) + 1));
  const topActs = Object.entries(actCount).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, n]) => ({ a: activityById(id), n })).filter(x => x.a);
  const tagCount = {};
  list.forEach(e => (e.tags || []).forEach(t => tagCount[t] = (tagCount[t] || 0) + 1));
  const topTags = Object.entries(tagCount).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const best = sortEntries(list.filter(e => e.favorite || e.mood === 5)).slice(0, 8);
  const mostMood = MOODS.map(m => ({ m, n: list.filter(e => e.mood === m.v).length })).sort((a, b) => b.n - a.n)[0];

  const page = h(`<div class="page">
    <div class="hero"><div><h1>🎉 Your ${year} in review</h1><p class="sub">A look back at your year of journaling.</p></div>
      <div class="row"><select id="yearSel">${years.map(y => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select><button class="btn" id="yrPdf">📄 Save as PDF</button></div></div>
    ${list.length ? '' : '<div class="empty"><div class="big">🌱</div>No entries in this year yet.</div>'}
    <div class="grid cols-4 ${list.length ? '' : 'hidden'}">
      <div class="card"><div class="big-num">${list.length}</div><div class="stat-label">entries</div></div>
      <div class="card"><div class="big-num">${words.toLocaleString()}</div><div class="stat-label">words written</div></div>
      <div class="card"><div class="big-num">🏆 ${st.best}</div><div class="stat-label">longest streak (days)</div></div>
      <div class="card"><div class="big-num">${mostMood && mostMood.n ? mostMood.m.e : '—'}</div><div class="stat-label">your most common mood</div></div>
    </div>
    <div class="${list.length ? '' : 'hidden'}">
    <h2>Mood by month</h2>
    <div class="card"><div class="month-bars">${MONTHS.map((m, i) => `<div class="mb"><div class="mb-bar" style="height:${moodsBy[i] ? moodsBy[i] * 20 : 4}%;background:${moodsBy[i] ? moodOf(Math.round(moodsBy[i])).color : 'var(--line)'}" title="${m}: ${moodsBy[i] ? moodOf(Math.round(moodsBy[i])).label : 'no mood'}"></div><div class="mb-e">${moodsBy[i] ? moodOf(Math.round(moodsBy[i])).e : ''}</div><div class="note">${m.slice(0, 3)}</div></div>`).join('')}</div>
      <p class="note">You wrote the most in <b>${MONTHS[bestMonth]}</b> (${perMonth[bestMonth]} entries).</p></div>
    <div class="grid cols-2" style="margin-top:16px">
      <div class="card"><h3 style="margin-top:0">What filled your days</h3>${topActs.map(x => `<div class="bar-row"><span class="lbl">${x.a.emoji} ${esc(x.a.name)}</span><span class="bar" style="width:${(x.n / topActs[0].n) * 60}%"></span><span class="note">${x.n}</span></div>`).join('') || '<p class="note">No activities picked this year.</p>'}</div>
      <div class="card"><h3 style="margin-top:0">Your top tags</h3>${topTags.map(([t, n]) => `<span class="tag">#${esc(t)} <small>${n}</small></span>`).join('') || '<p class="note">No tags this year.</p>'}</div>
    </div>
    ${photos.length ? `<h2>📸 Your year in photos</h2><div class="collage">${photos.slice(0, 30).map(p => `<img src="${imgUrl(p.f)}" data-id="${p.e.id}" title="${fmtShort(p.e.date)}">`).join('')}</div>` : ''}
    <h2>✨ Best moments</h2><p class="sub">Your favorite entries and your happiest days.</p><div id="bestList"></div>
    <h2>💌 A letter from ${aiName()}</h2>
    <div class="card"><p>${aiName()} can read your year and write you a warm letter about your big themes, what you got through and your brightest moments.</p><div id="yearLetter"></div>
      <button class="btn primary" id="letterBtn">✨ Write my year letter</button><p class="note">Your entries are sent to ${aiName()} only when you press this button.</p></div>
    </div>
  </div>`);
  main.appendChild(page);
  $('#yearSel').onchange = (ev) => go({ name: 'year', year: ev.target.value });
  $$('.collage img').forEach(i => i.onclick = () => go({ name: 'entry', id: i.dataset.id }));
  if ($('#bestList')) $('#bestList').appendChild(entryList(best, { empty: 'Star entries (☆) or pick 😄 to see them here.', emptyIcon: '⭐' }));
  const saved = (S.data.yearLetters || {})[year];
  if (saved) $('#yearLetter').innerHTML = `<div class="card ai-card" style="margin-bottom:12px"><div class="ai-text">${formatAi(saved)}</div></div>`;
  $('#letterBtn').onclick = (ev) => busy(ev.currentTarget, async () => {
    if (!(await aiHasKey())) { claudeSetupNeeded(); return; }
    if (list.length < 3) { toast('Write a few more entries this year first.'); return; }
    // spread the sample across the whole year
    const sorted = sortEntries(list.filter(aiMaySee)).reverse();
    const step = Math.max(1, Math.ceil(sorted.length / 120));
    const sample = sorted.filter((e, i) => i % step === 0 || e.favorite || e.mood === 5).slice(0, 160);
    const text = await window.api.aiYear(aiP({ year, stats: `${list.length} entries, ${words} words, longest streak ${st.best} days, most entries in ${MONTHS[bestMonth]}`,
      entries: sample.map(e => ({ date: e.date, notebook: (nbById(e.notebookId) || {}).name, mood: e.mood ? moodOf(e.mood).label : '', text: (e.title ? e.title + '. ' : '') + e.text.slice(0, 900) })) }));
    S.data.yearLetters = Object.assign({}, S.data.yearLetters, { [year]: text });
    save();
    $('#yearLetter').innerHTML = `<div class="card ai-card" style="margin-bottom:12px"><div class="ai-text">${formatAi(text)}</div></div>`;
  });
  $('#yrPdf').onclick = () => exportYearPdf(year, { list, words, st, moodsBy, topActs, topTags, photos, best, letter: (S.data.yearLetters || {})[year] });
}
