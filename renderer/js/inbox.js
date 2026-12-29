/* My Journal - entries written in from outside (Littlebird), through the inbox folder on the PC.
   The PC watches %USERPROFILE%\MyJournalInbox; each .md/.json file becomes an entry, saved the normal way,
   then the file moves to processed\ (or failed\ with a reason). Entries from Littlebird are marked, and by
   default they are never sent to Claude, ChatGPT or Gemini (setting lbInAi). The phone gets them through sync. */
let inboxRunning = false;

function inboxNotebook(name) {
  const nbs = S.data.notebooks;
  const want = String(name || '').trim().toLowerCase();
  if (want) {
    const plain = (n) => n.toLowerCase().replace(/\s*journal\s*$/, '').trim();
    const hit = nbs.find(n => n.name.toLowerCase() === want) || nbs.find(n => plain(n.name) === plain(want)) || nbs.find(n => n.name.toLowerCase().startsWith(want));
    if (hit) return hit;
  }
  return nbById(S.data.settings.inboxNotebook) || nbs.find(n => /daily/i.test(n.name)) || nbs[0];
}

function addInboxItem(it) {
  const nb = inboxNotebook(it.notebook);
  const date = it.date || todayStr();
  const html = JournalInbox.toHtml(it.body);
  const now = new Date().toISOString();
  if (it.mode === 'append') {
    const sameDay = S.data.entries.filter(e => e.notebookId === nb.id && e.date === date);
    const target = it.title ? sameDay.find(e => (e.title || '').toLowerCase() === it.title.toLowerCase()) : sortEntries(sameDay)[0];
    if (target) {
      target.html = (target.html || '') + html;
      target.text = plainText(target.html);
      if (it.tags) target.tags = Array.from(new Set((target.tags || []).concat(it.tags)));
      if (it.mood && !target.mood) target.mood = it.mood;
      target.updatedAt = now;
      return { entry: target, appended: true };
    }
  }
  const e = {
    id: uid(), notebookId: nb.id, date, time: it.time || nowTime(), title: it.title || '', html, text: plainText(html),
    mood: it.mood || null, activities: [], tags: Array.from(new Set(['littlebird'].concat(it.tags || []))), favorite: false,
    weather: null, place: null, ai: [], source: 'littlebird', createdAt: now, updatedAt: now
  };
  S.data.entries.push(e);
  return { entry: e, appended: false };
}

async function checkInbox() {
  if (inboxRunning || !S.data || S.restoring || S.platform === 'android') return 0;
  let added = 0;
  inboxRunning = true;
  try {
    const batch = await window.api.inboxTake();
    if (!batch || !batch.length) return 0;
    const results = [];
    for (const f of batch) {
      try { f.items.forEach(it => { addInboxItem(it); added++; }); results.push({ file: f.file, ok: true }); }
      catch (err) { results.push({ file: f.file, ok: false, why: cleanErr(err) }); }
    }
    if (added) await save(true);
    await window.api.inboxDone(results);
    if (added) {
      toast(`🐦 Littlebird added ${plural(added, 'entry').replace('entrys', 'entries')} to your journal.`, 5000);
      if (S.view && ['home', 'notebook', 'calendar'].includes(S.view.name)) go(Object.assign({}, S.view));
    }
  } catch (err) {
    console.warn('inbox', err);
  } finally { inboxRunning = false; }
  return added;
}

// AI never sees what Littlebird wrote unless the person turns that on.
function aiMaySee(e) { return !e || e.source !== 'littlebird' || !!(S.data && S.data.settings.lbInAi); }
