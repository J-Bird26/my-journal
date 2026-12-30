// node --test test/gemini-core.test.js
const test = require('node:test');
const assert = require('node:assert');
const G = require('../renderer/js/shared/gemini-core.js');
const P = require('../renderer/js/shared/prompts.js');
const res = (status, j) => ({ ok: status < 300, status, json: async () => j });
const says = (text, more) => res(200, { candidates: [Object.assign({ content: { role: 'model', parts: [{ text: 'thinking...', thought: true }, { text }] }, finishReason: 'STOP' }, more)] });
const entry = { notebook: 'Daily', date: '2026-01-02', title: 'A walk', text: 'I went for a walk.', persona: 'coach' };
const modelIn = (url) => /models\/([^:]+):generateContent$/.exec(url)[1];

test('the request has the entry, the personality, the thinking level and store:false', async () => {
  let seen;
  const out = await G.run(async (url, init) => { seen = { url, init, body: JSON.parse(init.body) }; return says('Lovely.'); }, 'AIza1', '', P, 'reflect', entry);
  assert.equal(out, 'Lovely.');
  assert.equal(modelIn(seen.url), 'gemini-helium');
  assert.equal(seen.init.headers['x-goog-api-key'], 'AIza1');
  assert.ok(!seen.url.includes('AIza1'));
  assert.match(seen.body.contents[0].parts[0].text, /I went for a walk/);
  assert.match(seen.body.systemInstruction.parts[0].text, /energetic coach/);
  assert.equal(seen.body.generationConfig.thinkingConfig.thinkingLevel, 'medium');
  assert.equal(seen.body.store, false);
});
test('every job uses a thinking level Gemini knows', () => {
  const inputs = { patterns: { range: 'x', entries: [] }, year: { year: 2026, stats: '', entries: [] }, call: { turns: [] }, ask: { entries: [], total: 0 }, week: { entries: [] }, askPlan: {}, callEntry: { turns: [] }, tags: {}, reflect: entry, test: {} };
  for (const t of Object.keys(P.TASKS)) assert.match(G.toGemini(P, t, inputs[t]).generationConfig.thinkingConfig.thinkingLevel, /^(low|medium|high)$/);
});
test('a busy model hands over to the other one', async () => {
  for (const status of [429, 503]) {
    const asked = [];
    const out = await G.run(async (url) => { asked.push(modelIn(url)); return asked.length === 1 ? res(status, {}) : says('Hi'); }, 'k', '', P, 'test');
    assert.equal(out, 'Hi'); assert.deepEqual(asked, ['gemini-helium', 'gemini-4-hydrogen']);
  }
});
test('a model that never answers does not hang the app', async () => {
  const keep = G.LIMITS.low; G.LIMITS.low = 40;
  try {
    let n = 0;
    assert.equal(await G.run(() => ++n === 1 ? new Promise(() => {}) : Promise.resolve(says('Hi')), 'k', '', P, 'test'), 'Hi');
    await assert.rejects(G.run(() => new Promise(() => {}), 'k', '', P, 'test'), /not answering right now/);
  } finally { G.LIMITS.low = keep; }
});
test('plain messages when something is wrong', async () => {
  const fails = (status, j, re, model) => assert.rejects(G.run(async () => res(status, j), 'k', model || '', P, 'test'), re);
  await assert.rejects(G.run(null, null, '', P, 'test'), /Add your Gemini API key/);
  await fails(400, { error: { message: 'API key not valid.', details: [{ reason: 'API_KEY_INVALID' }] } }, /did not accept your API key/);
  await fails(403, { error: { message: 'no' } }, /administrator/);
  await fails(404, { error: { message: 'no' } }, /does not know the model "gemini-x"/, 'models/gemini-x');
  await fails(429, {}, /reached its limit/);
  await fails(503, {}, /not answering right now/);
  await fails(200, { candidates: [{ finishReason: 'MAX_TOKENS' }] }, /ran out of room/);
  await assert.rejects(G.run(async () => { throw new TypeError('fetch failed'); }, 'k', '', P, 'test'), /internet connection/);
});
test('a refusal is said kindly', async () => {
  assert.match(await G.run(async () => res(200, { promptFeedback: { blockReason: 'SAFETY' } }), 'k', '', P, 'reflect', entry), /could not help with this entry/);
  assert.equal(await G.run(async () => res(200, { promptFeedback: { blockReason: 'SAFETY' } }), 'k', '', P, 'tags', {}), ''); // never turned into tags
});
