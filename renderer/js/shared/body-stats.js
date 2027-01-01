/* My Journal - which things go along with which symptoms. Counting only, on this device, nothing is sent.
   days: [{ symptoms: [ids], factors: [ids] or null }]. null = we don't know what the person did that day, so that day
   isn't used for factors. A pair only counts with enough days on both sides and a clear gap, so chance says less. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BodyStats = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MIN_DAYS = 4, MIN_TIMES = 3, MIN_GAP = 0.3;

  function goesWith(days, symptomIds, factorIds) {
    const known = days.filter(d => Array.isArray(d.factors)), out = [];
    for (const s of symptomIds) {
      const has = known.filter(d => d.symptoms.includes(s)).length;
      if (has < MIN_TIMES) continue;
      for (const f of factorIds) {
        if (f === s) continue;
        const on = known.filter(d => d.factors.includes(f)), off = known.filter(d => !d.factors.includes(f));
        if (on.length < MIN_DAYS || off.length < MIN_DAYS) continue;
        const a = on.filter(d => d.symptoms.includes(s)).length, b = off.filter(d => d.symptoms.includes(s)).length;
        const gap = a / on.length - b / off.length;
        if (Math.abs(gap) >= MIN_GAP) out.push({ symptom: s, factor: f, withDays: on.length, withHits: a, otherDays: off.length, otherHits: b, gap });
      }
    }
    return out.sort((x, y) => Math.abs(y.gap) - Math.abs(x.gap));
  }
  return { goesWith, MIN_DAYS };
});
