// node --test test/body-stats.test.js
const test = require('node:test');
const assert = require('node:assert');
const { goesWith } = require('../renderer/js/shared/body-stats.js');
const day = (symptoms, factors) => ({ symptoms, factors });
const many = (n, d) => Array.from({ length: n }, () => d);

test('a symptom that comes with a factor is found, with honest counts', () => {
  const r = goesWith([...many(4, day(['head'], ['screen'])), day([], ['screen']), ...many(5, day([], ['walk'])), day(['head'], ['walk'])], ['head'], ['screen']);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].withHits, r[0].withDays, r[0].otherHits, r[0].otherDays], [4, 5, 1, 6]);
  assert.ok(r[0].gap > 0);
});
test('fewer times counts too, as a negative gap', () => {
  const r = goesWith([...many(5, day([], ['walk'])), ...many(5, day(['head'], []))], ['head'], ['walk']);
  assert.equal(r[0].gap, -1);
});
test('too few days, a small gap, or unknown days say nothing', () => {
  assert.deepEqual(goesWith([...many(3, day(['head'], ['screen'])), ...many(9, day([], []))], ['head'], ['screen']), []);
  assert.deepEqual(goesWith([...many(5, day(['head'], ['screen'])), ...many(5, day(['head'], []))], ['head'], ['screen']), []);
  assert.deepEqual(goesWith([...many(5, day(['head'], ['screen'])), ...many(9, day([], null))], ['head'], ['screen']), []);
});
