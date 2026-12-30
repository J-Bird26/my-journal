/* My Journal - Ask your journal: a question in, an answer out of the person's own entries */
'use strict';

// kept only while the app is open (locking the journal clears it)
const ASK = { turns: [], draft: '', busy: false };
const ASK_IDEAS = ['When did I last feel this way?', 'What has been making me happy lately?', 'What do I worry about most?', 'What helped me on hard days?'];

const entriesWord = (n) => n === 1 ? '1 entry' : `${n.toLocaleString()} entries`;
const entryForAi = (e, text) => ({ date: e.date, notebook: (nbById(e.notebookId) || {}).name || '', mood: e.mood ? moodOf(e.mood).label : '',
  activities: e.activities.map(id => (activityById(id) || {}).name).filter(Boolean).join(', '), symptoms: symptomsForAi(e.date), title: e.title || '', text });
// the AI modules hand back this sentence when the AI declines
const aiDeclined = (t) => /could not help with this entry/.test(t);

function askBar({ autofocus } = {}) {
  const f = h(`<form class="ask-bar"><input type="text" class="ask-input" maxlength="500" enterkeyhint="send" autocomplete="off" aria-label="Ask your journal a question"
    placeholder="Ask your journal a question…" value="${esc(ASK.draft)}"><button class="btn primary" type="submit" ${ASK.busy ? 'disabled' : ''}>${ASK.busy ? 'Reading…' : 'Ask'}</button></form>`);
  const input = $('input', f);
  input.oninput = () => { ASK.draft = input.value; };
  f.onsubmit = (ev) => { ev.preventDefault(); askJournal(input.value); };
  if (autofocus) setTimeout(() => input.isConnected && input.focus(), 0);
  return f;
}

async function askJournal(question) {
  question = String(question || '').trim();
  if (ASK.busy) return;
  if (!question) { toast('Type a question first.'); return; }
  if (!(await aiHasKey())) { claudeSetupNeeded(); return; }
  if (ASK.busy) return;
  const mine = S.data.entries.filter(e => aiMaySee(e) && (e.title || (e.text || '').trim()));
  if (!mine.length) { toast('Write an entry first, then ask about it.'); return; }
  const turn = { q: question, by: aiName() };
  // earlier questions go along, so "and before that?" works
  const before = ASK.turns.filter(t => t.a).slice(-3).map(t => ({ q: t.q, a: t.plain }));
  ASK.turns.push(turn); ASK.draft = ''; ASK.busy = true;
  go({ name: 'ask' });
  try {
    let plan = AskCore.plainPlan(question);
    if (!AskCore.fits(mine)) {
      const dates = mine.map(e => e.date).sort();
      const count = {}; mine.forEach(e => (e.tags || []).forEach(t => { count[t] = (count[t] || 0) + 1; }));
      const tags = Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, 60);
      const reply = await window.api.aiAskPlan(aiP({ question, before, today: fmtLong(todayStr()), first: dates[0], last: dates[dates.length - 1], tags: tags.join(', ') }));
      plan = AskCore.readPlan(reply, question);
    }
    const sent = AskCore.pick(mine, plan);
    const a = String(await window.api.aiAsk(aiP({ question, before, today: `${fmtLong(todayStr())} (${todayStr()})`, total: mine.length, entries: sent.map(x => entryForAi(x.e, x.text)) })) || '').trim();
    if (!a) throw new Error(`${turn.by} sent back an empty answer. Please try again.`);
    if (aiDeclined(a)) throw new Error(`${turn.by} could not answer this one. Try asking it another way.`);
    turn.a = a; turn.ids = sent.map(x => x.e.id); turn.total = mine.length;
    turn.plain = AskCore.replaceMarks(a, sent.length, n => ` (${fmtShort(sent[n - 1].e.date)})`);
  } catch (e) {
    turn.error = cleanErr(e);
    if (!ASK.draft) ASK.draft = question; // so it can be sent again
  } finally {
    ASK.busy = false;
    if ($('#homeAsk')) $('#homeAsk').replaceChildren(askBar());
    if (S.data && S.view.name === 'ask') go({ name: 'ask' });
    else if (S.data) toast(turn.a ? 'Your journal has an answer. Open Memories, then Ask.' : 'Your question could not be answered: ' + turn.error, 5000);
  }
}

function askAnswer(t) {
  const el = h(`<div class="ask-turn"><div class="ask-q">${esc(t.q)}</div></div>`);
  if (t.error) { el.appendChild(h(`<p class="lock-error">${esc(t.error)}</p>`)); return el; }
  if (!t.a) { el.appendChild(h(`<div class="card ai-card"><span class="spin">⏳</span> ${esc(t.by)} is reading your entries. This can take a minute.</div>`)); return el; }
  const entryAt = (n) => entryById(t.ids[n - 1]);
  const text = AskCore.replaceMarks(formatAi(t.a), t.ids.length, n => { const e = entryAt(n); return e ? ` <button class="cite" data-id="${esc(e.id)}" title="${esc(e.title || 'Untitled')}">${fmtShort(e.date)}</button>` : ''; });
  const card = h(`<div class="card ai-card"><div class="ai-head">✨ ${esc(t.by)}</div><div class="ai-text">${text}</div>
    <div class="row ask-foot"><span class="note">${t.ids.length < t.total ? `Read the ${entriesWord(t.ids.length)} that fit your question best, out of ${t.total.toLocaleString()}.` : `Read ${t.total === 1 ? 'your 1 entry' : `all ${entriesWord(t.total)}`}.`}</span><span class="spacer"></span><button class="btn small ask-copy">Copy</button></div></div>`);
  $$('.cite', card).forEach(b => b.onclick = () => go({ name: 'entry', id: b.dataset.id }));
  $('.ask-copy', card).onclick = async () => { await window.api.copyText(t.plain.replace(/\*\*/g, '')); toast('Copied ✓'); };
  el.appendChild(card);
  const used = AskCore.cited(t.a, t.ids.length).map(entryAt).filter(Boolean);
  if (used.length) {
    const d = h(`<details class="ask-used"><summary>${used.length === 1 ? 'The entry' : `The ${used.length} entries`} this answer points to</summary></details>`);
    d.appendChild(entryList(sortEntries(used), {}));
    el.appendChild(d);
  }
  return el;
}

function renderAsk(main) {
  const page = h(`<div class="page"><h1>💬 Ask your journal</h1><p class="sub">Ask in your own words. ${aiName()} looks through your entries and shows which ones the answer came from.</p>
    <div id="askTurns"></div><div id="askForm"></div><div class="ask-ideas" id="askIdeas"></div>
    <p class="note">When you press Ask, your question and the entries that fit it are sent to ${aiName()}. This costs more than a reflection, because it reads many entries.${S.data.settings.lbInAi || !S.data.entries.some(e => e.source === 'littlebird') ? '' : ' Entries Littlebird wrote are left out.'}
      Answers aren't saved, so copy one if you want to keep it.</p></div>`);
  main.appendChild(page);
  const box = $('#askTurns', page);
  ASK.turns.forEach(t => box.appendChild(askAnswer(t)));
  $('#askForm', page).appendChild(askBar({ autofocus: S.platform !== 'android' && !ASK.busy }));
  if (!ASK.turns.length) ASK_IDEAS.forEach(q => {
    const b = h(`<button class="btn small">${esc(q)}</button>`);
    b.onclick = () => { ASK.draft = q; const i = $('.ask-input', page); i.value = q; i.focus(); };
    $('#askIdeas', page).appendChild(b);
  });
  else {
    if (!ASK.busy) { const b = h('<button class="btn small">Start over</button>'); b.onclick = () => { ASK.turns = []; ASK.draft = ''; go({ name: 'ask' }); }; $('#askIdeas', page).appendChild(b); }
    const lastTurn = box.lastElementChild;
    setTimeout(() => lastTurn.isConnected && lastTurn.scrollIntoView({ block: 'start' }), 0);
  }
}
