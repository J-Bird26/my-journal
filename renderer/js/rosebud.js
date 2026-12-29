/* My Journal - bringing in entries from a Rosebud export (Settings > General).
   shared/rosebud-parse.js reads the file; this shows what was found, adds the entries and can undo it right after.
   Everything happens on this device. Each entry remembers a key (rosebudKey), so choosing a newer export later
   only adds the entries that aren't here yet, even if the ones here were edited. */
'use strict';

const ROSEBUD_MAX = 100 * 1024 * 1024;
const manyEntries = (n) => plural(n, 'entry').replace('entrys', 'entries');

function pickRosebudFile() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.md,.markdown,.txt';
  inp.onchange = async () => { const f = inp.files && inp.files[0]; if (f) await openRosebudFile(f); };
  inp.click();
}

async function openRosebudFile(file) {
  let found;
  try {
    if (/\.zip$/i.test(file.name || '')) throw new Error('This is a zip file. Open it first, then pick the .md file inside it.');
    if (file.size > ROSEBUD_MAX) throw new Error('This file is over 100 MB, which is too big to read here.');
    toast('Reading your Rosebud file…', 8000);
    found = RosebudImport.parse(await file.text());
    $('#toast').classList.add('hidden');
    if (!found.entries.length && !found.problems.length) throw new Error('No journal entries were found in this file.');
  } catch (err) {
    $('#toast').classList.add('hidden');
    modal(`<h2>🌹 That didn't work</h2><p>${esc(cleanErr(err))}</p><p class="note">Nothing was added to your journal.</p><div class="modal-actions"><button class="btn primary" data-close>OK</button></div>`);
    return;
  }
  showRosebudFound(found);
}

// split into entries that are new and ones already here (or twice in the file)
function rosebudNew(found) {
  const have = new Set(S.data.entries.map(e => e.rosebudKey).filter(Boolean));
  return found.entries.filter(it => !have.has(it.key) && have.add(it.key));
}

function showRosebudFound(found) {
  const fresh = rosebudNew(found), dupes = found.entries.length - fresh.length;
  const dates = fresh.map(e => e.date).sort();
  const nbs = S.data.notebooks, own = nbs.find(n => /^rosebud( journal)?$/i.test(n.name));
  const problems = found.problems.length ? `<details><summary>⚠️ ${manyEntries(found.problems.length)} couldn't be read and will be left out</summary>
    <ul class="rb-list">${found.problems.map(p => `<li>“${esc(p.title)}” (line ${p.line}): ${esc(p.why)}</li>`).join('')}</ul></details>` : '';
  const facts = `<ul class="rb-facts">
      ${fresh.length ? `<li><b>${manyEntries(fresh.length)}</b> to add, ${dates[0] === dates[dates.length - 1] ? 'from ' + fmtShort(dates[0]) : `from ${fmtShort(dates[0])} to ${fmtShort(dates[dates.length - 1])}`}</li>` : ''}
      ${dupes ? `<li>${manyEntries(dupes)} already in your journal, so ${dupes === 1 ? 'it' : 'they'} will be skipped</li>` : ''}
      ${found.other.length ? `<li>Not brought in: ${esc(found.other.join(', '))}</li>` : ''}</ul>${problems}`;
  if (!fresh.length) {
    modal(`<h2>🌹 Nothing new to add</h2>${facts}<div class="modal-actions"><button class="btn primary" data-close>OK</button></div>`);
    return;
  }
  modal(`<h2>🌹 Your Rosebud entries</h2>${facts}
    <label class="field">Put them in<select id="rbNb">${own ? '' : '<option value="">🌹 A new notebook called Rosebud</option>'}${nbs.map(n => `<option value="${esc(n.id)}" ${own === n ? 'selected' : ''}>${esc(n.icon + ' ' + n.name)}</option>`).join('')}</select></label>
    <label class="check"><input type="checkbox" id="rbRef" checked> Keep Rosebud's reflections (shown below each entry, apart from your own words)</label>
    <p style="margin:14px 0 4px">Turn these into tags:</p>
    <div class="row"><label class="check"><input type="checkbox" id="rbTopics" checked> Topics</label><label class="check"><input type="checkbox" id="rbEmotions" checked> Emotions</label><label class="check"><input type="checkbox" id="rbPeople" checked> People</label></div>
    <p class="note">Rosebud's file has no time of day, so the entries only show a date.</p>
    <div class="modal-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="rbGo">Add ${manyEntries(fresh.length)}</button></div>`, {
    onOpen: (card) => {
      const on = (id) => $(id, card).checked;
      $('#rbGo', card).onclick = (ev) => {
        const opts = { notebookId: $('#rbNb', card).value, reflections: on('#rbRef'), topics: on('#rbTopics'), emotions: on('#rbEmotions'), people: on('#rbPeople') };
        busy(ev.currentTarget, async () => showRosebudDone(await addRosebud(found, opts)));
      };
    }
  });
}

async function addRosebud(found, opts) {
  const now = new Date().toISOString();
  let nb = nbById(opts.notebookId), madeNb = false;
  if (!nb) {
    nb = { id: uid(), name: 'Rosebud', icon: '🌹', cover: { type: 'preset', value: 'rose' }, prompts: [], template: '', routine: null, createdAt: now };
    S.data.notebooks.push(nb); madeNb = true;
  }
  const me = found.me.toLowerCase(), ids = [];
  for (const it of rosebudNew(found)) {
    const names = [].concat(opts.topics ? it.topics : [], opts.emotions ? it.emotions : [], opts.people ? it.people.filter(p => p.toLowerCase() !== me) : []);
    const html = RosebudImport.entryHtml(it);
    const e = {
      id: uid(), notebookId: nb.id, date: it.date, time: '', title: it.title, html, text: plainText(html), mood: null, activities: [],
      tags: Array.from(new Set(names.map(normTag).filter(Boolean))), favorite: false, weather: null, place: null,
      ai: opts.reflections && it.reflection ? [{ text: it.reflection, by: 'Rosebud', at: '' }] : [],
      source: 'rosebud', rosebudKey: it.key, rosebudTags: { emotions: it.emotions, people: it.people, topics: it.topics }, createdAt: now, updatedAt: now
    };
    S.data.entries.push(e); ids.push(e.id);
  }
  await save(true);
  renderSidebar();
  return { ids, nb, madeNb };
}

function showRosebudDone({ ids, nb, madeNb }) {
  modal(`<h2>🌹 ${manyEntries(ids.length)} added</h2><p>${ids.length === 1 ? 'It\'s' : 'They\'re'} in <b>${esc(nb.icon + ' ' + nb.name)}</b>, and in your calendar and search.</p>
    <p class="note">You can choose a newer Rosebud file any time. Entries that are already here are skipped.</p>
    <div class="modal-actions"><button class="btn" id="rbUndo">Undo</button><span class="spacer"></span><button class="btn primary" id="rbSee">See them</button></div>`, {
    onOpen: (card, close) => {
      $('#rbSee', card).onclick = () => { close(); go({ name: 'notebook', id: nb.id }); };
      $('#rbUndo', card).onclick = (ev) => busy(ev.currentTarget, async () => {
        const gone = new Set(ids);
        S.data.entries = S.data.entries.filter(e => !gone.has(e.id));
        if (madeNb && !S.data.entries.some(e => e.notebookId === nb.id)) S.data.notebooks = S.data.notebooks.filter(n => n.id !== nb.id);
        await save(true);
        close(); renderSidebar(); toast('Undone. Your journal is as it was before.', 4000);
      });
    }
  });
}
