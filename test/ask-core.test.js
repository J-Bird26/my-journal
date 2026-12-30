// node --test test/ask-core.test.js
const test = require('node:test');
const assert = require('node:assert');
const A = require('../renderer/js/shared/ask-core.js');
const P = require('../renderer/js/shared/prompts.js');
const Sync = require('../renderer/js/shared/sync-core.js');
const day = (i) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
const mk = (i, text, more) => Object.assign({ id: 'e' + i, date: day(i), title: '', text, tags: [], mood: null }, more);
const filler = 'Ordinary words about nothing special. '.repeat(15);
const big = (special = {}) => Array.from({ length: 800 }, (_, i) => mk(i, (special[i] || '') + filler));

test('a small journal is sent whole, oldest first', () => {
  const got = A.pick([mk(2, 'b'), mk(1, 'a')], A.plainPlan('anything'));
  assert.deepEqual(got.map(x => x.text), ['a', 'b']);
});
test('a big journal sends the matches and the newest entries, within the limit', () => {
  const list = big({ 100: 'My anxiety was loud. ', 400: 'Felt anxious on the bus. ' });
  const got = A.pick(list, A.readPlan('{"words":["anxi"],"from":"","to":"","moods":[]}', 'When was I nervous?'));
  const ids = got.map(x => x.e.id);
  for (const id of ['e100', 'e400', 'e799', 'e795']) assert.ok(ids.includes(id), id);
  assert.ok(got.reduce((a, x) => a + x.text.length, 0) <= A.BUDGET);
  assert.deepEqual(ids, ids.slice().sort((a, b) => a.slice(1) - b.slice(1)));
});
test('dates narrow the search, and a period with no entries is ignored', () => {
  const list = big();
  const inside = A.pick(list, { words: [], from: day(100), to: day(130), moods: [] }).filter(x => x.e.id !== 'e799' && +x.e.id.slice(1) < 795);
  assert.ok(inside.length > 20 && inside.every(x => x.e.date >= day(100) && x.e.date <= day(130)));
  assert.ok(A.pick(list, { words: [], from: '1999-01-01', to: '1999-02-01', moods: [] }).length > 20);
});
test('a broad question gets entries from the whole journal', () => {
  const got = A.pick(big(), { words: [], from: '', to: '', moods: [] }).map(x => +x.e.id.slice(1));
  assert.ok(got.some(i => i < 100) && got.some(i => i > 350 && i < 450) && got.some(i => i > 700));
});
test('a plan that cannot be read falls back to the question', () => {
  assert.deepEqual(A.readPlan('Sorry, no.', 'When did I last visit Grandma?').words, ['visit', 'grandma']);
  assert.deepEqual(A.readPlan('{"words": 5, "from": "soon", "to": null, "moods": ["4", 9]}', 'piano').moods, [4]);
  assert.equal(A.readPlan('{"from":"2021-05-01","to":"2021-01-01"}', 'x').from, '2021-01-01');
});
test('a long entry is shortened around the part that matches', () => {
  const t = A.clip('Start. ' + 'x '.repeat(4000) + 'the lighthouse ' + 'y '.repeat(4000), ['lighthouse']);
  assert.ok(t.startsWith('Start.') && t.includes('lighthouse') && t.length < 3100);
});
test('marks become links, and made-up numbers disappear', () => {
  assert.deepEqual(A.cited('One [2]. Two [1, 2]. Three [9] [0].', 3), [2, 1]);
  assert.equal(A.replaceMarks('One [2]. Three [9].', 3, n => `<${n}>`), 'One<2>. Three.');
});
test('the prompts carry the entries, and say when only part is shown', () => {
  const e = { date: day(1), notebook: 'Daily', title: 'T', text: 'Body' };
  const part = P.TASKS.ask.build({ question: 'Q?', today: 'x', total: 50, entries: [e], before: [{ q: 'Old?', a: 'Yes' }] });
  assert.match(part, /\[1\] 2020-01-02 \| Daily\nT\nBody/); assert.match(part, /seeing only part/); assert.match(part, /Me: Old\?/);
  assert.doesNotMatch(P.TASKS.ask.build({ question: 'Q?', today: 'x', total: 1, entries: [e] }), /seeing only part/);
  assert.match(P.TASKS.week.build({ from: 'a', to: 'b', entries: [e] }), /Body/);
});
test('recaps sync: newest wins, a deleted one stays deleted, an older app without recaps loses nothing', () => {
  const base = { notebooks: [], entries: [], daylogs: [], settings: {} };
  const r = (at, text) => ({ id: 'wr-1', text, updatedAt: at });
  assert.equal(Sync.merge({ ...base, weekrecaps: [r('1', 'a')] }, { ...base, weekrecaps: [r('2', 'b')] }).weekrecaps[0].text, 'b');
  const now = new Date().toISOString();
  assert.equal(Sync.merge({ ...base, weekrecaps: [], deleted: { 'wr-1': now } }, { ...base, weekrecaps: [r('2', 'b')] }).weekrecaps.length, 0);
  assert.equal(Sync.merge({ ...base, weekrecaps: [r('1', 'a')] }, base).weekrecaps.length, 1);
});
