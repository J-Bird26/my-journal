/* My Journal - Your week: a look back at the last 7 days, on Home */
'use strict';

const WEEK = { busy: false };
const weekRange = () => ({ from: addDays(todayStr(), -6), to: todayStr() });
const fmtDay = (s) => parseDate(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const recapsNewest = () => S.data.weekrecaps.slice().sort((a, b) => b.to.localeCompare(a.to));
const recapHtml = (r) => `<div class="ai-text">${formatAi(r.text)}</div><p class="note week-by">✨ Written by ${esc(r.by)} for ${fmtDay(r.from)} to ${fmtDay(r.to)}</p>`;

async function writeWeekRecap() {
  if (WEEK.busy) return;
  if (!(await aiHasKey())) { claudeSetupNeeded(); return; }
  if (WEEK.busy) return;
  const { from, to } = weekRange();
  const list = sortEntries(S.data.entries.filter(e => e.date >= from && e.date <= to && aiMaySee(e) && (e.title || (e.text || '').trim())));
  if (list.length < 2) { toast('Write at least 2 entries in these 7 days first.'); return; }
  WEEK.busy = true; weekRedraw();
  const by = aiName();
  try {
    let room = 60000; // newest first, so a very long week keeps its latest days
    const send = [];
    for (const e of list) { const text = AskCore.clip(e.text, [], 4000); if (send.length && text.length > room) break; room -= text.length; send.push(entryForAi(e, text)); }
    const text = String(await window.api.aiWeek(aiP({ from: fmtLong(from), to: fmtLong(to), entries: send.reverse() })) || '').trim();
    if (!text) throw new Error(`${by} sent back an empty answer. Please try again.`);
    if (aiDeclined(text)) throw new Error(`${by} could not write a recap of this week.`);
    // S.data may have been replaced by a sync in the meantime, so look it up again here
    const id = 'wr-' + to, r = { id, from, to, text, by, at: new Date().toISOString() };
    S.data.weekrecaps = S.data.weekrecaps.filter(x => x.id !== id).concat(r);
    save();
    if (S.view.name !== 'home') toast('Your weekly recap is on Home.');
  } catch (e) { toast(cleanErr(e), 6000); }
  finally { WEEK.busy = false; weekRedraw(); }
}
function weekRedraw() {
  const old = $('#weekCard'); if (!old || !S.data) return;
  const fresh = weekCard();
  if (fresh) old.replaceWith(fresh); else old.remove();
}

function weekCard() {
  const { from, to } = weekRange();
  const list = S.data.entries.filter(e => e.date >= from && e.date <= to);
  const all = recapsNewest();
  if (!list.length && !all.length) return null;
  const now = all.find(r => r.to >= from && r.to <= to);
  const avg = dayMoods(list), days = daySet(list);
  const words = list.reduce((a, e) => a + wordCount(e.text), 0);
  const strip = Array.from({ length: 7 }, (_, i) => addDays(from, i)).map(d => {
    const m = avg[d] == null ? null : moodOf(Math.round(avg[d]));
    return `<button class="week-day ${days.has(d) ? 'wrote' : ''}" data-d="${d}" title="${fmtLong(d)}${m ? ': ' + m.label : ''}"><span>${DOW[parseDate(d).getDay()]}</span><b>${m ? m.e : days.has(d) ? '✍️' : '·'}</b></button>`;
  }).join('');
  const el = h(`<div class="card week-card" id="weekCard">
    <div class="week-head"><div><b>🗓️ Your week</b><p class="note">${fmtDay(from)} to ${fmtDay(to)} · ${entriesWord(list.length)} on ${plural(days.size, 'day')} · ${words.toLocaleString()} ${words === 1 ? 'word' : 'words'}</p></div><div class="week-days">${strip}</div></div>
    ${now ? recapHtml(now) : ''}
    <div class="row week-foot"><button class="btn ${now ? 'small' : 'primary'}" id="weekGo" ${WEEK.busy ? 'disabled' : ''}>${WEEK.busy ? '<span class="spin">⏳</span> Writing…' : now ? 'Write a new one' : '✨ Write my recap'}</button>
      ${all.length > (now ? 1 : 0) ? '<button class="btn small ghost" id="weekOld">Earlier recaps</button>' : ''}
      ${now ? '' : `<span class="note">${aiName()} reads these 7 days, only when you press this, and writes about your themes, wins and mood.</span>`}</div></div>`);
  $$('.week-day', el).forEach(b => b.onclick = () => go({ name: 'calendar', month: b.dataset.d.slice(0, 7), day: b.dataset.d }));
  $('#weekGo', el).onclick = writeWeekRecap;
  if ($('#weekOld', el)) $('#weekOld', el).onclick = () => weekHistory(now && now.id);
  return el;
}

function weekHistory(skipId) {
  const list = recapsNewest().filter(r => r.id !== skipId);
  modal(`<h2>Earlier recaps</h2>${list.map(r => `<div class="card ai-card" data-r="${esc(r.id)}">${recapHtml(r)}<button class="btn small" data-del="${esc(r.id)}">Delete</button></div>`).join('')}
    <div class="modal-actions"><button class="btn" data-close>Close</button></div>`, { wide: true, onOpen: (card, close) => {
    $$('[data-del]', card).forEach(b => b.onclick = async () => {
      const id = b.dataset.del; close();
      if (!(await confirmBox('Delete this recap?', 'Your entries stay as they are. Only the recap is deleted.', 'Delete', true))) return;
      S.data.weekrecaps = S.data.weekrecaps.filter(r => r.id !== id); save(); weekRedraw(); toast('Recap deleted');
    });
  } });
}
