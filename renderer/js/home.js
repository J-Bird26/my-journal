/* My Journal - the cards on Home: which ones are pinned, and in what order (Edit button on Home) */
'use strict';

const HOME_DEFAULT = ['routine', 'gratitude', 'talk', 'calm', 'body', 'write'];
const HOME_SECTIONS = [['ask', '💬', 'Ask your journal'], ['week', '🗓️', 'Your week'], ['otd', '🕰️', 'On this day'], ['recent', '📄', 'Recent entries']];
const homeCards = () => S.data.settings.homeCards || HOME_DEFAULT;
const homeShows = (section) => !(S.data.settings.homeHide || []).includes(section);

const gratitudeNb = () => S.data.notebooks.find(n => /gratitude/i.test(n.name)) || S.data.notebooks[0];
const CALM_CARDS = { breathe: ['🍃', 'Breathe', 'Slow, guided breaths'], guided: ['🧘', 'Guided session', 'A voice to follow for a few minutes'], timer: ['🔔', 'Quiet timer', 'Silence, with a bell at the end'], sounds: ['🌧️', 'Calm sounds', 'Rain, ocean, wind and more'] };

// what a card looks like and does; null when it can't be shown (for example its notebook was deleted).
// name is what the Edit list calls it, when that differs from the title
function homeCard(id) {
  const [kind, arg] = [id.split(':')[0], id.slice(id.indexOf(':') + 1)];
  if (kind === 'routine') {
    const hr = new Date().getHours();
    const nb = S.data.notebooks.find(n => n.routine && (hr < 15 ? /morning/i : /(evening|night)/i).test(n.routine.name));
    const c = { emoji: hr < 15 ? '🌅' : '🌙', name: 'Morning and evening routine', button: 'Start', primary: true };
    return nb ? Object.assign(c, { title: nb.routine.name, note: `${nb.routine.questions.length} short questions, about 5 minutes`, run: () => startRoutine(nb.id) }) : Object.assign(c, { off: true });
  }
  if (kind === 'gratitude') {
    const nb = gratitudeNb();
    return nb ? { emoji: nb.icon || '🙏', title: 'Quick ' + (nb.name.replace(/journal/i, '').trim() || nb.name), note: 'Jot down what you\'re thankful for', button: 'Write', run: () => newEntry(nb.id) } : null;
  }
  if (kind === 'talk') return { emoji: '📞', title: 'Talk it out', note: `A short voice call with ${callPersona().name.toLowerCase()}. It writes the entry for you.`, button: 'Call', run: () => pickNotebookThen(startCall) };
  if (kind === 'calm' && id !== 'calm') {
    const c = CALM_CARDS[arg];
    return c ? { emoji: c[0], title: c[1], note: c[2], button: 'Open', run: () => { calmKeep(Object.assign(calmPick(), { tab: arg })); go({ name: 'calm' }); } } : null;
  }
  if (kind === 'calm') {
    const today = calmMinutes(todayStr());
    return { emoji: '🌿', title: 'Take a moment', note: today ? minutesWord(today) + ' of quiet today' : 'Breathe, a guided session, a timer or calm sounds', button: 'Open', run: () => go({ name: 'calm' }) };
  }
  if (kind === 'body') {
    const list = daySymptoms(todayStr()), done = bodyLogged(todayStr());
    return { emoji: '🩺', name: 'How\'s your body?', title: done ? 'Body logged today' : 'How\'s your body?', button: done ? 'Edit' : 'Log', run: () => openBodyLog(todayStr(), () => go({ name: 'home' })),
      note: list.length ? list.slice(0, 3).map(s => s.name).join(', ') + (list.length > 3 ? '…' : '') : done ? 'Feeling fine' : 'A few taps, or just “Feeling fine”' };
  }
  if (kind === 'write') {
    const wrote = streaks().wroteToday;
    return { emoji: wrote ? '✅' : '✍️', name: 'New entry', title: wrote ? 'You wrote today!' : 'Nothing yet today', note: wrote ? 'Keep your streak going tomorrow.' : 'A few lines keeps your streak alive.', button: 'New entry', run: () => pickNotebookThen(newEntry) };
  }
  if (kind === 'nb') {
    const nb = nbById(arg);
    return nb ? { emoji: nb.icon || '📓', title: nb.name, note: 'Start a new entry in this notebook', button: 'Write', run: () => newEntry(nb.id) } : null;
  }
  return null;
}

function renderHomeCards(box) {
  for (const id of homeCards()) {
    const c = homeCard(id);
    if (!c || c.off) continue;
    const el = h(`<div class="card quick-card" data-card="${esc(id)}"><div class="big">${esc(c.emoji)}</div><div><b>${esc(c.title)}</b><p class="note">${esc(c.note)}</p></div><button class="btn ${c.primary ? 'primary' : ''}">${c.button}</button></div>`);
    el.querySelector('button').onclick = c.run;
    box.appendChild(el);
  }
  const n = box.children.length;
  box.className = 'grid ' + (n === 4 ? 'cols-2' : n === 5 ? 'cols-3 quick-5' : 'cols-3');
}

function editHome() {
  modal('', { onOpen: (card, close) => {
    const set = (k, v) => { S.data.settings[k] = v; save(); go({ name: 'home' }); draw(); };
    const draw = () => {
      const on = homeCards().filter(homeCard), grat = gratitudeNb();
      const all = HOME_DEFAULT.concat(Object.keys(CALM_CARDS).map(k => 'calm:' + k), S.data.notebooks.filter(n => n !== grat).map(n => 'nb:' + n.id));
      const off = all.filter(id => !on.includes(id) && homeCard(id));
      const row = (id, buttons) => { const c = homeCard(id), name = c.name || c.title; return `<div class="he-row" data-id="${esc(id)}"><span class="bl-ico">${esc(c.emoji)}</span><b>${esc(name)}</b>${buttons(esc(name))}</div>`; };
      const top = card.scrollTop;
      card.innerHTML = `<h2>Edit Home</h2><div class="sym-label">Pinned</div>
        ${on.map((id, i) => row(id, n => `<button class="icon-btn" data-up ${i ? '' : 'disabled'} aria-label="Move ${n} up">↑</button><button class="icon-btn" data-down ${i < on.length - 1 ? '' : 'disabled'} aria-label="Move ${n} down">↓</button><button class="icon-btn" data-off aria-label="Remove ${n}">✕</button>`)).join('') || '<p class="note">Nothing pinned. Add something below.</p>'}
        ${off.length ? `<div class="sym-label">Add to Home</div>${off.map(id => row(id, n => `<button class="btn small" data-on aria-label="Add ${n}">＋ Add</button>`)).join('')}` : ''}
        <div class="sym-label">Further down the page</div>
        ${HOME_SECTIONS.map(([id, e, n]) => `<label class="he-row"><span class="bl-ico">${e}</span><b>${n}</b><input type="checkbox" data-sec="${id}" ${homeShows(id) ? 'checked' : ''}></label>`).join('')}
        <div class="modal-actions he-foot"><button class="btn ghost" id="heReset">Start over</button><button class="btn primary" id="heDone">Done</button></div>`;
      card.scrollTop = top;
      $$('.he-row[data-id]', card).forEach(r => {
        const id = r.dataset.id, i = on.indexOf(id), b = (k) => $(`[data-${k}]`, r);
        const move = (to) => { const l = on.slice(); l.splice(to, 0, l.splice(i, 1)[0]); set('homeCards', l); };
        if (i < 0) { b('on').onclick = () => set('homeCards', on.concat(id)); return; }
        b('up').onclick = () => move(i - 1);
        b('down').onclick = () => move(i + 1);
        b('off').onclick = () => set('homeCards', on.filter(x => x !== id));
      });
      $$('[data-sec]', card).forEach(c => c.onchange = () => set('homeHide', $$('[data-sec]', card).filter(x => !x.checked).map(x => x.dataset.sec)));
      $('#heReset', card).onclick = () => { S.data.settings.homeHide = []; set('homeCards', HOME_DEFAULT.slice()); };
      $('#heDone', card).onclick = close;
    };
    draw(); card.scrollTop = 0;
  } });
}
