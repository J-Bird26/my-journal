// node --test test/calm.test.js
const test = require('node:test');
const assert = require('node:assert');
const C = require('../renderer/js/shared/calm-core.js');
const Snd = require('../renderer/js/shared/calm-sounds.js');
const Sync = require('../renderer/js/shared/sync-core.js');

test('breathing follows its steps and sessions end on a whole breath', () => {
  const box = C.BREATHS.find(b => b.id === 'box');
  assert.deepEqual([0, 3.9, 4, 8, 12, 16].map(t => C.breathAt(box, t).kind), ['in', 'in', 'hold', 'out', 'hold', 'in']);
  assert.equal(C.breathAt(box, 1.5).left, 3);
  for (const b of C.BREATHS) for (const m of [1, 3, 5, 10]) {
    const s = C.breathSeconds(b, m), len = b.steps.reduce((a, x) => a + x[1], 0);
    assert.equal(s % len, 0); assert.ok(Math.abs(s - m * 60) <= len / 2);
  }
});
test('every guided session fits its lengths and ends on time, also with a slower or faster voice', () => {
  for (const g of C.GUIDED) for (const m of g.mins) for (const speed of [0.7, 1, 1.25]) {
    let t = 0;
    g.lines.forEach((l, i) => { t += C.sayTime(l[0]) * speed; const p = C.pauseAfter(g.lines, i, m * 60 - t); assert.ok(p >= 1 && p < 200, g.id + ' pause ' + p); t += p; });
    assert.ok(Math.abs(t - m * 60) < 8, `${g.id} ${m} min at ${speed}: ${t}`);
  }
});
test('bells', () => {
  assert.deepEqual(C.bellTimes(600, 'half'), [300]);
  assert.deepEqual(C.bellTimes(900, 5), [300, 600]);
  assert.deepEqual(C.bellTimes(600, 0), []);
});
test('sounds are real, even, and loop without a click', () => {
  const rate = 16000;
  for (const s of Snd.SOUNDS) {
    const d = Snd.make(s.id, rate); let sum = 0, peak = 0, step = 0;
    for (let i = 0; i < d.length; i++) { assert.ok(Number.isFinite(d[i])); sum += d[i] * d[i]; peak = Math.max(peak, Math.abs(d[i])); if (i) step = Math.max(step, Math.abs(d[i] - d[i - 1])); }
    const rms = Math.sqrt(sum / d.length);
    assert.ok(rms > 0.08 && rms < 0.13, s.id + ' rms ' + rms); assert.ok(peak <= 0.95);
    assert.ok(Math.abs(d[0] - d[d.length - 1]) <= step, s.id + ' seam');
  }
});
test('quiet minutes from two devices are both kept', () => {
  const base = { entries: [], notebooks: [], settings: {} }, l = (id) => ({ id, min: 3, updatedAt: '2027-01-01' });
  assert.equal(Sync.merge({ ...base, calmlogs: [l('a')] }, { ...base, calmlogs: [l('b')] }).calmlogs.length, 2);
  assert.equal(Sync.merge({ ...base, calmlogs: [l('a')] }, base).calmlogs.length, 1);
});
