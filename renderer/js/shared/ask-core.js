/* My Journal - "Ask your journal": choosing which entries go with a question, and reading the [n] marks
   in the answer. No network and no screens here, so it can be tested on its own. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AskCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const BUDGET = 100000;    // characters of journal text sent with one question
  const PER_ENTRY = 3000;   // a longer entry is shortened, around the part that matches
  const NEWEST = 5;         // always included, so "this way" and "lately" mean something
  const FILL_TO = 30;       // with few matches, add a spread of other entries for background

  const STOP = new Set(('a about after again all also am an and any are as at be been before being but by can could did do does doing down ever ' +
    'feel feeling felt few for from get got had has have having he her here him his how i if in into is it its journal just know last lately like made make me more most much my ' +
    'myself no not now of off on once one or other our out over say she should so some still such tell than that the their them then there these they thing things this ' +
    'those through time times to too under until up us very was way we were what when where which while who why will with would write wrote you your').split(' '));

  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'").toLowerCase();
  const wordsOf = (s) => norm(s).match(/[\p{L}\p{N}]+(?:'[\p{L}]+)?/gu) || [];
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

  // the question's own words, used when the AI's search plan can't be read
  const plainPlan = (question) => ({ words: Array.from(new Set(wordsOf(question).filter(w => w.length > 2 && !STOP.has(w)))), from: '', to: '', moods: [] });

  function readPlan(reply, question) {
    const own = plainPlan(question);
    const m = /\{[\s\S]*\}/.exec(String(reply || ''));
    let j = null;
    try { j = m && JSON.parse(m[0]); } catch (_) {}
    if (!j || typeof j !== 'object') return own;
    const words = (Array.isArray(j.words) ? j.words : []).filter(w => typeof w === 'string').map(w => wordsOf(w).join(' ')).filter(w => w.length > 1);
    let from = isDate(j.from) ? j.from : '', to = isDate(j.to) ? j.to : '';
    if (from && to && from > to) [from, to] = [to, from];
    return { words: Array.from(new Set(words.concat(own.words))).slice(0, 40), from, to, moods: (Array.isArray(j.moods) ? j.moods : []).map(Number).filter(n => n >= 1 && n <= 5) };
  }

  function clip(text, terms, max = PER_ENTRY) {
    text = String(text || '');
    if (text.length <= max) return text;
    const lo = text.toLowerCase();
    const at = (terms || []).map(t => lo.indexOf(t)).filter(i => i >= 0).sort((a, b) => a - b)[0];
    if (at === undefined || at < max - 300) return text.slice(0, max) + ' …';
    const head = Math.floor(max / 4), rest = max - head, start = Math.max(head, at - 300);
    return text.slice(0, head) + ' … ' + text.slice(start, start + rest) + (start + rest < text.length ? ' …' : '');
  }

  const size = (e, max) => Math.min((e.text || '').length, max) + (e.title || '').length + 120;
  const byDate = (a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''));
  function spread(list, n) {
    if (list.length <= n) return list.slice();
    return Array.from({ length: n }, (_, i) => list[Math.floor(i * list.length / n)]);
  }

  const fits = (entries, budget = BUDGET) => entries.reduce((a, e) => a + size(e, Infinity), 0) <= budget;

  // how well each entry matches: rare words count for more, title and tags count double
  function score(entries, plan) {
    const docs = entries.map(e => {
      const body = wordsOf(e.text), top = wordsOf([e.title, (e.tags || []).join(' ')].join(' '));
      return { e, body, top, flat: ' ' + body.join(' ') + ' ', flatTop: ' ' + top.join(' ') + ' ' };
    });
    const count = (list, flat, t) => {
      if (t.includes(' ')) return flat.split(' ' + t).length - 1;
      return list.reduce((n, w) => n + (w === t || (t.length >= 4 && w.startsWith(t)) ? 1 : 0), 0);
    };
    const out = docs.map(d => ({ e: d.e, s: 0 }));
    for (const t of plan.words) {
      const n = docs.map(d => Math.min(3, count(d.body, d.flat, t)) + 2 * Math.min(1, count(d.top, d.flatTop, t)));
      const df = n.filter(Boolean).length;
      if (!df) continue;
      const idf = Math.log(1 + entries.length / df);
      n.forEach((x, i) => { out[i].s += Math.sqrt(x) * idf; });
    }
    if (plan.moods.length) out.forEach(x => { if (plan.moods.includes(x.e.mood)) x.s += 1; });
    return out;
  }

  // entries (any order) + plan -> the ones to send, oldest first, each with its text already shortened
  function pick(entries, plan, budget = BUDGET) {
    const all = entries.slice().sort(byDate);
    if (fits(all, budget)) return all.map(e => ({ e, text: e.text || '' }));
    let pool = all.filter(e => (!plan.from || e.date >= plan.from) && (!plan.to || e.date <= plan.to));
    if (!pool.length) pool = all;
    const chosen = new Map(); let used = 0;
    const add = (e) => {
      if (chosen.has(e)) return;
      const s = size(e, PER_ENTRY);
      if (used + s > budget) return;
      used += s; chosen.set(e, clip(e.text, plan.words));
    };
    all.slice(-NEWEST).forEach(add);
    const hits = score(pool, plan).filter(x => x.s > 0).sort((a, b) => b.s - a.s || byDate(b.e, a.e));
    hits.forEach(x => add(x.e));
    // a broad question ("how have I changed?") has few words to look for: show it the whole period instead
    if (!plan.words.length || !hits.length) spread(pool, Math.floor(budget / 700)).forEach(add);
    else if (chosen.size < FILL_TO) spread(pool, FILL_TO - chosen.size).forEach(add);
    return Array.from(chosen, ([e, text]) => ({ e, text })).sort((a, b) => byDate(a.e, b.e));
  }

  // "[3]" and "[3, 7]" in an answer -> the numbers that really exist, in order of appearance
  const MARK = /\s?\[(\d+(?:\s*[,;]\s*\d+)*)\]/g;
  const numbers = (s, n) => s.split(/[,;]/).map(Number).filter(x => x >= 1 && x <= n);
  function cited(text, n) {
    const out = [];
    for (const m of String(text).matchAll(MARK)) for (const x of numbers(m[1], n)) if (!out.includes(x)) out.push(x);
    return out;
  }
  // replaces each mark with what fn(number) returns; marks for entries that don't exist disappear
  const replaceMarks = (text, n, fn) => String(text).replace(MARK, (_, s) => numbers(s, n).map(fn).join(''));

  return { BUDGET, PER_ENTRY, readPlan, plainPlan, clip, fits, pick, cited, replaceMarks };
});
