/* My Journal - calm sounds, made by the app itself: nothing is downloaded and it works offline.
   make(id, rate) gives one seamless loop of sound as a Float32Array. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CalmSounds = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SOUNDS = [
    { id: 'rain', emoji: '🌧️', name: 'Rain' }, { id: 'ocean', emoji: '🌊', name: 'Ocean' }, { id: 'wind', emoji: '🍃', name: 'Wind' },
    { id: 'brown', emoji: '🟤', name: 'Brown noise' }, { id: 'hum', emoji: '🎶', name: 'Warm hum' }
  ];
  const LOOP = 24, FADE = 2, TAU = Math.PI * 2;

  function random(seed) { // small seeded generator, so a sound is the same every time
    return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function pink(n, rnd) {
    const o = new Float32Array(n); let a = 0, b = 0, c = 0;
    for (let i = 0; i < n; i++) { const w = rnd() * 2 - 1; a = 0.99765 * a + w * 0.0990460; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; o[i] = (a + b + c + w * 0.1848) * 0.2; }
    return o;
  }
  function brown(n, rnd) {
    const o = new Float32Array(n); let y = 0;
    for (let i = 0; i < n; i++) { y = (y + 0.02 * (rnd() * 2 - 1)) / 1.02; o[i] = y * 3.5; }
    return o;
  }

  const MAKE = {
    brown: (n, rate, rnd) => brown(n, rnd),
    rain(n, rate, rnd) {
      const o = pink(n, rnd), k = Math.exp(-TAU * 500 / rate); let x0 = 0, y = 0;
      for (let i = 0; i < n; i++) { const x = o[i]; y = k * (y + x - x0); x0 = x; o[i] = y; } // takes the rumble out
      for (let d = 0, count = Math.floor(n / rate * 45); d < count; d++) { // single drops
        const at = Math.floor(rnd() * n), f = 1200 + rnd() * 3200, loud = 0.05 + rnd() * rnd() * 0.3, len = Math.floor(rate * 0.018);
        for (let i = 0; i < len && at + i < n; i++) o[at + i] += Math.sin(TAU * f * i / rate) * loud * Math.exp(-i / len * 5);
      }
      return o;
    },
    ocean(n, rate, rnd) {
      const deep = brown(n, rnd), foam = pink(n, rnd), o = new Float32Array(n); let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / rate, p = (t % 8) / 8, big = [1, 0.7, 0.85][Math.floor(t / 8) % 3];
        const swell = big * (p < 0.35 ? Math.pow(Math.sin(p / 0.35 * Math.PI / 2), 2) : Math.pow(Math.cos((p - 0.35) / 0.65 * Math.PI / 2), 1.6));
        const open = 0.04 + 0.3 * swell; low += open * (foam[i] - low); // brighter as the wave breaks
        o[i] = deep[i] * (0.25 + 0.45 * swell) + low * 1.3 * swell;
      }
      return o;
    },
    wind(n, rate, rnd) {
      const src = pink(n, rnd), o = new Float32Array(n); let lo = 0, band = 0;
      for (let i = 0; i < n; i++) {
        const t = i / rate / LOOP * TAU, gust = 0.5 + 0.25 * Math.sin(2 * t) + 0.15 * Math.sin(3 * t + 1) + 0.1 * Math.sin(5 * t + 2);
        const f = 2 * Math.sin(Math.PI * (220 + 380 * gust) / rate), hi = src[i] - lo - 0.5 * band;
        band += f * hi; lo += f * band;
        o[i] = (band * 0.7 + lo * 0.5) * (0.3 + gust);
      }
      return o;
    },
    hum(n, rate) { // every tone fits the loop a whole number of times
      const tones = [[110, 1, 1], [165, 0.6, 2], [220, 0.5, 3], [277.25, 0.25, 2], [330, 0.2, 5]], o = new Float32Array(n);
      for (const [f, loud, slow] of tones) { const whole = Math.round(f * LOOP) / LOOP; for (let i = 0; i < n; i++) { const t = i / rate; o[i] += Math.sin(TAU * whole * t) * loud * (0.65 + 0.35 * Math.sin(TAU * slow * t / LOOP + f)); } }
      return o;
    }
  };

  function make(id, rate) {
    const n = Math.floor(LOOP * rate), fade = Math.floor(FADE * rate), long = MAKE[id](n + fade, rate, random(7));
    const o = long.slice(0, n);
    if (id !== 'hum') for (let i = 0; i < fade; i++) { const p = i / fade * Math.PI / 2; o[i] = long[i] * Math.sin(p) + long[n + i] * Math.cos(p); } // the end flows into the start
    let sum = 0; for (let i = 0; i < n; i++) sum += o[i] * o[i];
    const gain = 0.11 / (Math.sqrt(sum / n) || 1);
    for (let i = 0; i < n; i++) o[i] = Math.max(-0.95, Math.min(0.95, o[i] * gain));
    return o;
  }
  return { SOUNDS, LOOP, make };
});
