/* My Journal - save as PDF */
'use strict';

function pdfShell(title, inner) {
  const s = S.data.settings;
  const font = (f) => new URL('fonts/' + f, location.href).href;
  const faces = [['Lora', 'lora'], ['Merriweather', 'merriweather'], ['Playfair Display', 'playfair-display'], ['Nunito', 'nunito'], ['Caveat', 'caveat'], ['Patrick Hand', 'patrick-hand']]
    .map(([n, f]) => `@font-face{font-family:'${n}';src:url(${font(f + '-latin-400-normal.woff2')});font-weight:400}` + (f !== 'patrick-hand' ? `@font-face{font-family:'${n}';src:url(${font(f + '-latin-700-normal.woff2')});font-weight:700}` : '')).join('');
  const accent = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#c9787f';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${faces}
    body{font-family:'${s.entryFont}',Georgia,serif;color:#3d322e;font-size:${Math.min(15, s.entrySize || 15)}px;line-height:1.65;margin:0}
    h1,h2,h3{font-family:'${s.titleFont}',Georgia,serif;color:#3d322e}
    .cover{height:92vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;page-break-after:always}
    .cover h1{font-size:44px;margin:0}.cover p{color:#8a7a72;font-size:16px}
    .entry{page-break-inside:auto;margin-bottom:34px;padding-bottom:22px;border-bottom:1px solid #eadfd5}
    .entry.break{page-break-before:always}
    .meta{color:#8a7a72;font-size:12px;font-family:'Nunito',sans-serif;margin-bottom:8px}
    .entry h2.t{font-size:24px;margin:0 0 4px}
    img{max-width:100%;max-height:520px;border-radius:10px;margin:8px 0;page-break-inside:avoid}
    img.small{max-width:45%;display:inline-block;margin-right:8px}
    blockquote{border-left:3px solid ${accent};margin:8px 0;padding-left:12px;color:#7b6c64;font-style:italic}
    mark{background:${accent}44}
    ul.checklist{list-style:none;padding-left:4px}ul.checklist li:before{content:'☐ '}ul.checklist li.done:before{content:'☑ '}
    .tags span{display:inline-block;font-family:'Nunito',sans-serif;font-size:11px;background:#f3ebe3;border-radius:10px;padding:1px 8px;margin-right:4px}
    .ai{background:#f7f1fb;border-radius:10px;padding:10px 14px;margin-top:10px;font-family:'Nunito',sans-serif;font-size:12px}
    .stats{display:flex;gap:12px;flex-wrap:wrap}.stat{flex:1;min-width:120px;border:1px solid #eadfd5;border-radius:12px;padding:12px;text-align:center}
    .stat b{display:block;font-size:26px;font-family:'${s.titleFont}',serif}
    .collage{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.collage img{width:100%;height:120px;object-fit:cover;margin:0;border-radius:6px}
    .voice{color:#8a7a72;font-style:italic}
  </style></head><body>${inner}</body></html>`;
}

function entryPdfHtml(e, i) {
  const nb = nbById(e.notebookId);
  const d = document.createElement('div');
  d.innerHTML = e.html || '';
  d.querySelectorAll('img[data-file]').forEach(img => img.setAttribute('src', imgUrl(img.dataset.file)));
  d.querySelectorAll('.voice-note').forEach(v => { v.outerHTML = '<p class="voice">🎙️ Voice note</p>'; });
  const mood = moodOf(e.mood);
  const acts = e.activities.map(id => activityById(id)).filter(Boolean).map(a => a.emoji + ' ' + esc(a.name)).join(' · ');
  return `<div class="entry ${i > 0 && (e.html || '').includes('<img') ? 'break' : ''}">
    <div class="meta">${fmtLong(e.date)}${e.time ? ' · ' + fmtTime(e.time) : ''}${nb ? ' · ' + esc(nb.icon + ' ' + nb.name) : ''}${mood ? ' · ' + mood.e + ' ' + mood.label : ''}${e.weather ? ' · ' + e.weather.icon + ' ' + e.weather.temp + '°' + e.weather.unit : ''}${e.place ? ' · 📍 ' + esc(e.place) : ''}</div>
    <h2 class="t">${e.favorite ? '⭐ ' : ''}${esc(e.title || 'Untitled')}</h2>
    ${acts ? `<div class="meta">${acts}</div>` : ''}
    <div>${d.innerHTML}</div>
    ${(e.tags || []).length ? `<div class="tags">${e.tags.map(t => `<span>#${esc(t)}</span>`).join('')}</div>` : ''}
    ${(e.ai || []).map(a => `<div class="ai">✨ ${formatAi(a.text)}</div>`).join('')}
  </div>`;
}

async function exportEntriesPdf(list, title, subtitle) {
  if (!list.length) { toast('There are no entries to save.'); return; }
  const sorted = list.slice().sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const cover = sorted.length > 1 ? `<div class="cover"><div style="font-size:60px">📔</div><h1>${esc(title)}</h1><p>${subtitle || (fmtShort(sorted[0].date) + ' – ' + fmtShort(sorted[sorted.length - 1].date))}</p><p>${plural(sorted.length, 'entry').replace('entrys', 'entries')}</p></div>` : '';
  const html = pdfShell(title, cover + sorted.map(entryPdfHtml).join(''));
  toast('Making your PDF…');
  try { const p = await window.api.exportPdf({ html, suggestedName: title.replace(/[\\/:*?"<>|]/g, '') }); if (p) toast('PDF saved ✓'); }
  catch (e) { toast('Could not make the PDF: ' + cleanErr(e), 5000); }
}

function pdfRangeDialog(list, title) {
  if (!list.length) { toast('There are no entries to save yet.'); return; }
  const dates = list.map(e => e.date).sort();
  modal(`<h2>📄 Save “${esc(title)}” as PDF</h2>
    <div class="row"><label class="field">From<input type="date" id="pFrom" value="${dates[0]}"></label><label class="field">To<input type="date" id="pTo" value="${dates[dates.length - 1]}"></label></div>
    <label class="check"><input type="checkbox" id="pFav"> Only my favorites ⭐</label>
    <div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="pGo">Save PDF</button></div>`, {
    onOpen: (card, close) => {
      $('#pGo', card).onclick = () => {
        const f = $('#pFrom', card).value, t = $('#pTo', card).value, fav = $('#pFav', card).checked;
        const pick = list.filter(e => e.date >= f && e.date <= t && (!fav || e.favorite));
        close(); exportEntriesPdf(pick, title);
      };
    }
  });
}

function exportYearPdf(year, d) {
  const moodRow = MONTHS.map((m, i) => `<td style="text-align:center;padding:4px">${d.moodsBy[i] ? moodOf(Math.round(d.moodsBy[i])).e : '·'}<br><small>${m.slice(0, 3)}</small></td>`).join('');
  const inner = `<div class="cover"><div style="font-size:60px">🎉</div><h1>My ${year} in review</h1><p>${plural(d.list.length, 'entry').replace('entrys', 'entries')} · ${d.words.toLocaleString()} words</p></div>
    <h1>My ${year}</h1>
    <div class="stats"><div class="stat"><b>${d.list.length}</b>entries</div><div class="stat"><b>${d.words.toLocaleString()}</b>words</div><div class="stat"><b>${d.st.best}</b>longest streak</div><div class="stat"><b>${d.photos.length}</b>photos</div></div>
    <h2>Mood by month</h2><table style="width:100%"><tr>${moodRow}</tr></table>
    ${d.topActs.length ? `<h2>What filled my days</h2><p>${d.topActs.map(x => x.a.emoji + ' ' + esc(x.a.name) + ' (' + x.n + ')').join(' · ')}</p>` : ''}
    ${d.topTags.length ? `<h2>Top tags</h2><div class="tags">${d.topTags.map(([t, n]) => `<span>#${esc(t)} ${n}</span>`).join('')}</div>` : ''}
    ${d.letter ? `<h2>💌 A letter about my year</h2><div>${formatAi(d.letter)}</div>` : ''}
    ${d.photos.length ? `<h2>My year in photos</h2><div class="collage">${d.photos.slice(0, 24).map(p => `<img src="${imgUrl(p.f)}">`).join('')}</div>` : ''}
    ${d.best.length ? `<h2 style="page-break-before:always">Best moments</h2>${d.best.map(entryPdfHtml).join('')}` : ''}`;
  toast('Making your PDF…');
  window.api.exportPdf({ html: pdfShell(year + ' in review', inner), suggestedName: 'My ' + year + ' in review' })
    .then(p => p && toast('PDF saved ✓')).catch(e => toast('Could not make the PDF: ' + cleanErr(e), 5000));
}
