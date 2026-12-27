/* My Journal - auto tagging.
   Suggestions come from your own words on this device (no internet needed). Claude can also suggest tags,
   but only when you tap ✨ or turn on "Claude suggests tags" in Settings. Symptoms are never sent for this. */
'use strict';

// tag -> words that point to it (lowercase; a word ending in * matches any ending)
const TAG_WORDS = {
  family: ['family', 'mom', 'mother', 'dad', 'father', 'parents', 'sister', 'brother', 'grandma', 'grandpa', 'aunt', 'uncle', 'cousin*', 'son', 'daughter', 'husband', 'wife'],
  kids: ['kid*', 'child*', 'son', 'daughter', 'school', 'homework', 'baby'],
  work: ['work*', 'job', 'boss', 'office', 'meeting*', 'project*', 'client*', 'deadline*', 'coworker*', 'email*', 'software', 'shift'],
  health: ['doctor', 'appointment', 'sick', 'pain', 'headache', 'medicine', 'medication*', 'health*', 'therapy', 'therapist', 'symptom*'],
  sleep: ['sleep*', 'slept', 'nap*', 'insomnia', 'tired', 'exhausted', 'bed', 'bedtime'],
  exercise: ['exercise*', 'workout*', 'gym', 'walk*', 'run', 'ran', 'running', 'yoga', 'swim*', 'hike*', 'hiking', 'bike', 'stretch*'],
  friends: ['friend*', 'buddy', 'bestie', 'hang out', 'hung out'],
  money: ['money', 'bill*', 'budget*', 'pay', 'paid', 'debt', 'bank', 'savings', 'spend*', 'spent', 'rent', 'mortgage'],
  faith: ['god', 'pray*', 'prayer*', 'church', 'faith', 'bible', 'higher power', 'spiritual*', 'bless*', 'worship'],
  recovery: ['recovery', 'meeting', 'sponsor', 'codependen*', 'sober*', 'sobriety', 'boundar*', 'surrender*', 'amends', 'al-anon', 'coda'],
  home: ['home', 'house', 'clean*', 'laundry', 'cook*', 'dishes', 'garden*', 'decorat*', 'chores'],
  food: ['dinner', 'lunch', 'breakfast', 'cook*', 'recipe*', 'restaurant', 'ate', 'eat*', 'cappuccino', 'coffee', 'sugar*', 'treat*'],
  nature: ['outside', 'outdoors', 'park', 'sun', 'sunny', 'rain', 'snow', 'tree*', 'beach', 'lake', 'garden*', 'bird*', 'sky'],
  travel: ['trip*', 'travel*', 'vacation', 'flight', 'airport', 'hotel', 'road trip'],
  anxiety: ['anxious', 'anxiety', 'worr*', 'stress*', 'overwhelm*', 'panic', 'nervous', 'fear*', 'scared'],
  rest: ['rest*', 'relax*', 'slow down', 'calm', 'peace*', 'quiet', 'bath', 'shower'],
  creative: ['paint*', 'draw*', 'craft*', 'sew*', 'knit*', 'music', 'sing*', 'creative', 'art', 'photo*'],
  learning: ['learn*', 'read*', 'book*', 'class', 'course', 'study*', 'book club'],
  'self-care': ['self-care', 'self care', 'me time', 'massage', 'nails', 'hair', 'skincare', 'pamper*'],
  holidays: ['christmas', 'thanksgiving', 'easter', 'birthday', 'holiday*', 'halloween', 'new year', 'tree']
};

const tagSettings = () => Object.assign({ mode: 'suggest', claude: false }, S.data.settings.autoTags || {});
const normTag = (t) => String(t || '').trim().replace(/^#/, '').replace(/\s+/g, '-').replace(/[^\p{L}\p{N}\-_]/gu, '').toLowerCase().slice(0, 30);
const knownTags = () => {
  const n = {};
  for (const e of S.data.entries) for (const t of e.tags || []) n[t] = (n[t] || 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1]).map(x => x[0]);
};

function wordHit(text, w) {
  if (w.includes(' ')) return text.includes(w.replace(/\*$/, ''));
  const stem = w.replace(/\*$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('\\b' + stem + (w.endsWith('*') ? '' : 's?\\b'), 'i').test(text);
}

// suggestions from the words alone (fast, private, offline)
function keywordTags(e) {
  const text = ((e.title || '') + ' ' + (e.text || '')).toLowerCase();
  if (text.trim().split(/\s+/).length < 4) return [];
  const score = {};
  for (const [tag, words] of Object.entries(TAG_WORDS)) {
    const hits = words.filter(w => wordHit(text, w)).length;
    if (hits) score[tag] = hits;
  }
  // tags you already use, when the word itself shows up
  for (const t of knownTags()) if (!score[t] && t.length > 2 && wordHit(text, t.replace(/-/g, ' '))) score[t] = 1.5;
  // the notebook's own theme
  const nb = nbById(e.notebookId);
  if (nb && /gratitude/i.test(nb.name)) score.gratitude = (score.gratitude || 0) + 1;
  return Object.entries(score).sort((a, b) => b[1] - a[1]).map(x => x[0]).slice(0, 5);
}

// word-based suggestions live only in memory (recomputed when needed), Claude's are kept on the entry
const KW_SUG = new Map();
function pendingSuggestions(e) {
  if (!KW_SUG.has(e.id)) KW_SUG.set(e.id, keywordTags(e));
  const skip = new Set([...(e.tags || []), ...(e.tagsDismissed || [])]);
  return Array.from(new Set([...(e.tagClaude || []), ...KW_SUG.get(e.id)])).filter(t => !skip.has(t));
}

// called while writing (after a short pause)
let tagTimer = null, claudeTagTimer = null;
function scheduleTagSuggest(e) {
  const ts = tagSettings();
  if (ts.mode === 'off') return;
  clearTimeout(tagTimer);
  tagTimer = setTimeout(() => {
    if (!S.view || S.view.name !== 'entry' || S.view.id !== e.id) return;
    KW_SUG.set(e.id, keywordTags(e));
    applyOrShow(e);
  }, 2500);
  if (ts.claude) {
    clearTimeout(claudeTagTimer);
    claudeTagTimer = setTimeout(() => claudeTags(e, false), 12000);
  }
}

function applyOrShow(e) {
  const ts = tagSettings();
  if (ts.mode === 'apply') {
    const add = pendingSuggestions(e).slice(0, 4);
    if (add.length) { e.tags.push(...add); save(); }
  }
  if ($('#tagsRow')) renderTags(e);
}

async function claudeTags(e, manual) {
  if (!aiMaySee(e)) { if (manual) toast('Littlebird wrote this entry, so it isn\'t sent to ' + aiName() + '.'); return; }
  if (wordCount(e.text) < (manual ? 3 : 15)) { if (manual) toast('Write a little more first.'); return; }
  const sig = String(e.text.length) + ':' + e.text.slice(0, 60);
  if (!manual && e.tagClaudeSig === sig) return;
  if (!(await aiHasKey())) { if (manual) claudeSetupNeeded(); return; }
  try {
    const text = await window.api.aiTags(aiP({ title: e.title, text: e.text.slice(0, 6000), known: knownTags().slice(0, 60).join(', ') }));
    const tags = String(text || '').split(/[,\n]/).map(normTag).filter(t => t && t.length > 1).slice(0, 4);
    e.tagClaude = tags;
    e.tagClaudeSig = sig;
    e.tagsDismissed = (e.tagsDismissed || []).filter(t => !(manual && tags.includes(t)));
    save();
    if (S.view && S.view.name === 'entry' && S.view.id === e.id) applyOrShow(e);
    if (manual && !pendingSuggestions(e).length) toast(aiName() + ' agrees with the tags you have.');
  } catch (err) { if (manual) toast(cleanErr(err), 6000); }
}

// the chip row under the tags
function suggestRowHtml(e) {
  const sug = pendingSuggestions(e);
  return `<div class="tag-suggest">${sug.length ? `<span class="note">Suggested:</span>${sug.map(t => `<button class="tag sug" data-add="${esc(t)}" title="Add this tag">＋ #${esc(t)}</button>`).join('')}<button class="icon-btn small" id="sugNo" title="Hide these suggestions">✕</button>` : ''}
    <button class="tag ghost" id="sugAi" title="Ask ${aiName()} to suggest tags for this entry">✨ Suggest tags</button></div>`;
}
function wireSuggestRow(e) {
  $$('[data-add]').forEach(b => b.onclick = () => { const t = b.dataset.add; if (!e.tags.includes(t)) e.tags.push(t); save(); renderTags(e); });
  if ($('#sugNo')) $('#sugNo').onclick = () => { e.tagsDismissed = Array.from(new Set([...(e.tagsDismissed || []), ...pendingSuggestions(e)])); save(); renderTags(e); };
  $('#sugAi').onclick = (ev) => busy(ev.currentTarget, () => claudeTags(e, true));
}

// Settings > Mood, activities & body
function renderTagSettings(body) {
  const ts = tagSettings();
  const card = h(`<div class="card" style="margin-top:16px"><h3 style="margin-top:0">🏷️ Auto tagging</h3>
    <p class="note">While you write, My Journal looks at your words and suggests tags, reusing the ones you already have. This happens on this device and needs no internet.</p>
    <div class="seg" id="tagMode">${[['suggest', 'Suggest, I choose'], ['apply', 'Add them for me'], ['off', 'Off']].map(([v, l]) => `<button data-v="${v}" class="${ts.mode === v ? 'on' : ''}">${l}</button>`).join('')}</div>
    <label class="check" style="margin-top:14px"><input type="checkbox" id="tagClaude" ${ts.claude ? 'checked' : ''}> Also let ${aiName()} suggest tags while I write</label>
    <p class="note">Off unless you turn it on. When it's on, the words of the entry you're writing go to ${aiName()} a few seconds after you stop typing (about a tenth of a cent each time). Your symptoms are never sent. The ✨ Suggest tags button works either way, only when you tap it.</p></div>`);
  body.appendChild(card);
  $$('#tagMode button', card).forEach(b => b.onclick = () => { S.data.settings.autoTags = Object.assign(tagSettings(), { mode: b.dataset.v }); save(); $$('#tagMode button', card).forEach(x => x.classList.toggle('on', x === b)); });
  $('#tagClaude', card).onchange = (ev) => { S.data.settings.autoTags = Object.assign(tagSettings(), { claude: ev.target.checked }); save(); };
}
