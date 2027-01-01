/* My Journal - Take a moment: breathing, guided sessions, a quiet timer and calm sounds.
   Everything runs on this device, with no account and no AI. Sound and bells are planned ahead on the audio clock,
   so they stay on time when the screen is off (see window.api.calmOn). */
'use strict';

let CALM = null; // the session that is running
const CALM_LEAD = 4; // seconds to settle before it starts
const calmTabs = [['breathe', 'Breathe'], ['guided', 'Guided'], ['timer', 'Timer'], ['sounds', 'Sounds']];
function calmPick() {
  let p = {}; try { p = JSON.parse(localStorage.getItem('calm') || '{}'); } catch (_) {}
  return Object.assign({ tab: 'breathe', breathe: 'slow', breatheMin: 3, guided: 'pause', guidedMin: 3, timerMin: 10, bells: 'none', sounds: 'rain', soundsMin: 30, bg: '', vol: 0.6, cues: true }, p);
}
const calmKeep = (p) => localStorage.setItem('calm', JSON.stringify(p));
const calmMinutes = (since) => Math.round(S.data.calmlogs.filter(c => c.date >= since).reduce((a, c) => a + c.min, 0));
const minutesWord = (n) => plural(n, 'minute');

function calmCard() {
  const today = calmMinutes(todayStr());
  const el = h(`<div class="card quick-card"><div class="big">🌿</div><div><b>Take a moment</b><p class="note">${today ? minutesWord(today) + ' of quiet today' : 'Breathe, a guided session, a timer or calm sounds'}</p></div><button class="btn">Open</button></div>`);
  el.querySelector('button').onclick = () => go({ name: 'calm' });
  return el;
}

function renderCalm(main) {
  const p = calmPick(), week = calmMinutes(addDays(todayStr(), -6));
  const chips = (key, list) => `<div class="chips calm-chips">${list.map(([v, l]) => `<button class="chip ${String(p[key]) === String(v) ? 'on' : ''}" data-k="${key}" data-v="${v}" aria-pressed="${String(p[key]) === String(v)}">${l}</button>`).join('')}</div>`;
  const mins = (key, list) => `<div class="sym-label">How long</div>${chips(key, list.map(m => [m, m ? m + ' min' : 'Until I stop']))}`;
  const dots = (key, list) => `<div class="sym-grid calm-grid">${list.map(x => `<button class="sym ${p[key] === x.id ? 'on' : ''}" data-k="${key}" data-v="${x.id}" aria-pressed="${p[key] === x.id}"><span class="sym-dot">${x.emoji}</span><span class="sym-name">${esc(x.name)}</span></button>`).join('')}</div>`;
  const behind = `<div class="sym-label">Sound in the background</div>${chips('bg', [['', 'None']].concat(CalmSounds.SOUNDS.map(s => [s.id, s.emoji + ' ' + s.name])))}`;
  const breath = CalmCore.BREATHS.find(b => b.id === p.breathe), guide = CalmCore.GUIDED.find(g => g.id === p.guided);
  if (!guide.mins.includes(Number(p.guidedMin))) p.guidedMin = guide.mins[0];
  const body = {
    breathe: () => dots('breathe', CalmCore.BREATHS) + `<p class="note calm-note">${breath.note} Stop if you feel dizzy.</p>` + mins('breatheMin', [1, 3, 5, 10]) + behind,
    guided: () => dots('guided', CalmCore.GUIDED) + `<p class="note calm-note">${guide.note} Read by your ${S.platform === 'android' ? 'phone' : 'computer'}'s own voice.</p>` + mins('guidedMin', guide.mins) + behind,
    timer: () => mins('timerMin', [3, 5, 10, 15, 20, 30, 45]) + `<div class="sym-label">Bell along the way</div>${chips('bells', [['none', 'Only at the end'], ['half', 'Halfway'], ['5', 'Every 5 min']])}` + behind,
    sounds: () => dots('sounds', CalmSounds.SOUNDS) + mins('soundsMin', [15, 30, 60, 0]) + '<p class="note calm-note">It fades out softly at the end.</p>'
  };
  const page = h(`<div class="page calm-page"><button class="btn ghost small" id="backBtn">‹ Home</button>
    <h1>Take a moment</h1><p class="sub">${week ? minutesWord(week) + ' of quiet in the last 7 days' : 'A few quiet minutes, just for you.'}</p>
    <div class="seg">${calmTabs.map(([id, l]) => `<button data-t="${id}" class="${id === p.tab ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="card">${body[p.tab]()}<button class="btn primary calm-go" id="calmGo">Start</button></div>
    ${S.platform === 'android' ? '<p class="note">You can turn the screen off. It keeps going.</p>' : ''}</div>`);
  main.appendChild(page);
  const redraw = () => { const y = main.scrollTop; main.innerHTML = ''; renderCalm(main); main.scrollTop = y; };
  $('#backBtn', page).onclick = () => go({ name: 'home' });
  $$('[data-t]', page).forEach(b => b.onclick = () => { p.tab = b.dataset.t; calmKeep(p); redraw(); });
  $$('[data-k]', page).forEach(b => b.onclick = () => { const v = b.dataset.v; p[b.dataset.k] = /Min$/.test(b.dataset.k) ? Number(v) : v; calmKeep(p); redraw(); });
  $('#calmGo', page).onclick = () => startCalm(p);
}

// ---------- sound ----------
function calmBell(C, at, loud = 0.22) {
  for (const [f, l, secs] of [[1, 1, 6], [2, .5, 4], [2.76, .35, 3], [5.4, .12, 1.5]]) {
    const o = C.ctx.createOscillator(), g = C.ctx.createGain();
    o.frequency.value = 396 * f; o.connect(g); g.connect(C.out);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud * l, at + .01); g.gain.exponentialRampToValueAtTime(.0001, at + secs);
    o.start(at); o.stop(at + secs + .1);
  }
}
// a soft tone that rises as you breathe in and falls as you breathe out, for closed eyes
function calmBreathTones(C, b, from, to) {
  for (let t = from; t < to - .5;) for (const [kind, secs] of b.steps) {
    if (kind !== 'hold') {
      const o = C.ctx.createOscillator(), g = C.ctx.createGain(), lo = 174, hi = 261;
      o.connect(g); g.connect(C.cues);
      o.frequency.setValueAtTime(kind === 'in' ? lo : hi, t); o.frequency.linearRampToValueAtTime(kind === 'in' ? hi : lo, t + secs);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.07, t + secs * .3); g.gain.linearRampToValueAtTime(0, t + secs * .95);
      o.start(t); o.stop(t + secs);
    }
    t += secs;
  }
}
function calmBackground(C, id, end, fade) {
  const data = CalmSounds.make(id, C.ctx.sampleRate), buf = C.ctx.createBuffer(1, data.length, C.ctx.sampleRate);
  buf.copyToChannel(data, 0);
  const shape = C.ctx.createGain(), sides = C.ctx.createChannelMerger(2);
  shape.connect(C.volume); sides.connect(shape);
  [0, 1].forEach(side => { const s = C.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(sides, 0, side); s.start(0, side * 9.5); });
  shape.gain.setValueAtTime(0, 0); shape.gain.linearRampToValueAtTime(1, 3);
  if (end < Infinity) { shape.gain.setValueAtTime(1, Math.max(3, end - fade)); shape.gain.linearRampToValueAtTime(0, end); }
}

// ---------- a session ----------
function startCalm(p) {
  if (CALM) return;
  const tab = p.tab, min = Number(p[tab + 'Min']);
  const breath = tab === 'breathe' && CalmCore.BREATHS.find(b => b.id === p.breathe);
  const guide = tab === 'guided' && CalmCore.GUIDED.find(g => g.id === p.guided);
  const sound = tab === 'sounds' && CalmSounds.SOUNDS.find(s => s.id === p.sounds);
  const secs = breath ? CalmCore.breathSeconds(breath, min) : min ? min * 60 : Infinity;
  const lead = sound ? 0 : CALM_LEAD;
  const C = CALM = { p, tab, breath, guide, sound, lead, end: lead + secs, waits: [], paused: false, over: false, date: todayStr(), time: nowTime(),
    name: breath ? breath.name : guide ? guide.name : sound ? sound.name : 'Quiet timer', emoji: (breath || guide || sound || { emoji: '🌿' }).emoji, ctx: new AudioContext() };
  C.out = C.ctx.createGain(); C.out.connect(C.ctx.destination);
  C.volume = C.ctx.createGain(); C.volume.gain.value = p.vol; C.volume.connect(C.out);
  C.cues = C.ctx.createGain(); C.cues.gain.value = p.cues ? 1 : 0; C.cues.connect(C.out);
  const bg = sound ? sound.id : p.bg;
  if (bg) calmBackground(C, bg, C.end, sound ? Math.min(60, secs / 4) : 6);
  if (!sound) { calmBell(C, .3); if (!(guide && guide.quietEnd)) calmBell(C, C.end); }
  if (breath) calmBreathTones(C, breath, lead, C.end);
  if (tab === 'timer') CalmCore.bellTimes(secs, p.bells === 'half' ? 'half' : Number(p.bells) || 0).forEach(t => calmBell(C, lead + t, .12));

  const el = C.el = h(`<div class="call-screen calm-screen" id="calmScreen" role="dialog" aria-label="${esc(C.name)}">
    <div class="call-top"><span>${C.emoji} ${esc(C.name)}</span><span id="calmLeft"></span></div>
    <div class="calm-stage"><div class="calm-orb" id="calmOrb"></div><div class="calm-word" id="calmWord" aria-live="polite">${sound ? '' : 'Get comfortable'}</div></div>
    <div class="call-caption" id="calmLine" aria-live="polite"></div>
    ${bg ? `<label class="calm-vol">🔉 <input type="range" id="calmVol" min="0" max="1" step="0.05" value="${p.vol}" aria-label="Background sound"></label>` : ''}
    <div class="call-actions">
      <button class="call-btn" id="calmPause"><span>⏸</span><small>Pause</small></button>
      ${breath || guide ? '<button class="call-btn" id="calmCues"></button>' : ''}
      <button class="call-btn" id="calmEnd"><span>⏹</span><small>End</small></button>
    </div></div>`);
  document.body.appendChild(el);
  window.__callBack = () => { if (C.over) closeCalm(); else endCalm(); return true; };
  window.__calmTick = calmTick;
  C.timer = setInterval(calmTick, 200);
  window.api.calmOn(C.name);
  $('#calmEnd', el).onclick = () => endCalm();
  $('#calmPause', el).onclick = () => {
    C.paused = !C.paused;
    if (C.paused) { C.ctx.suspend(); Speech.quiet(); } else C.ctx.resume();
    el.classList.toggle('paused', C.paused);
    $('#calmPause', el).innerHTML = C.paused ? '<span>▶</span><small>Go on</small>' : '<span>⏸</span><small>Pause</small>';
    calmTick();
  };
  if ($('#calmVol', el)) $('#calmVol', el).oninput = (ev) => { p.vol = Number(ev.target.value); C.volume.gain.value = p.vol; calmKeep(p); };
  if ($('#calmCues', el)) {
    const draw = () => { $('#calmCues', el).innerHTML = `<span>${p.cues ? '🔊' : '🔇'}</span><small>${guide ? 'Voice' : 'Tones'} ${p.cues ? 'on' : 'off'}</small>`; };
    $('#calmCues', el).onclick = () => { p.cues = !p.cues; C.cues.gain.value = p.cues ? 1 : 0; calmKeep(p); if (guide && !p.cues) Speech.quiet(); draw(); };
    draw();
  }
  if (guide) calmGuide(C);
  calmTick();
}

// resolves when the session clock reaches t (the clock stands still while paused)
const calmUntil = (C, t) => new Promise(r => C.waits.push([t, r]));
async function calmGuide(C) {
  const lines = C.guide.lines;
  await calmUntil(C, C.lead);
  for (let i = 0; i < lines.length && !C.over; i++) {
    const text = lines[i][0], from = C.ctx.currentTime;
    $('#calmLine', C.el).textContent = text; $('#calmWord', C.el).textContent = '';
    if (C.p.cues) await Speech.speak(text, .85); else await calmUntil(C, from + CalmCore.sayTime(text));
    if (C.over) return;
    if (C.paused) { await calmUntil(C, C.ctx.currentTime + .01); i--; continue; } // paused in the middle of a line: say it again
    await calmUntil(C, C.ctx.currentTime + CalmCore.pauseAfter(lines, i, C.end - C.ctx.currentTime));
  }
}

function calmTick() {
  const C = CALM; if (!C || C.over || C.paused) return;
  if (C.ctx.state !== 'running') C.ctx.resume(); // for example after a phone call
  const t = C.ctx.currentTime, el = C.el;
  const left = Math.max(0, Math.ceil(C.end - Math.max(t, C.lead)));
  $('#calmLeft', el).textContent = C.end === Infinity ? '' : Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
  const due = C.waits.filter(w => t >= w[0]); C.waits = C.waits.filter(w => t < w[0]); due.forEach(w => w[1]());
  if (C.breath && t >= C.lead && t < C.end) {
    const b = CalmCore.breathAt(C.breath, t - C.lead), orb = $('#calmOrb', el);
    if (b.key !== C.key) {
      C.key = b.key;
      if (b.kind !== 'hold') { orb.style.transitionDuration = (b.secs - b.into) + 's'; orb.style.transform = `scale(${b.kind === 'in' ? 1 : .5})`; }
      $('#calmWord', el).innerHTML = `${b.word}<b></b>`;
    }
    $('#calmWord b', el).textContent = b.left;
  } else if (C.tab === 'timer' && t >= C.lead) $('#calmWord', el).textContent = '';
  if (t >= C.end) endCalm(true);
}

function endCalm(done) {
  const C = CALM; if (!C || C.over) return;
  C.over = true; clearInterval(C.timer); Speech.quiet();
  C.waits.splice(0).forEach(w => w[1]());
  const min = Math.round(Math.max(0, Math.min(C.ctx.currentTime, C.end) - C.lead) / 6) / 10; // one decimal
  if (!C.sound && (done || min >= 1) && min > 0) {
    S.data.calmlogs.push({ id: 'calm-' + uid(), date: C.date, time: C.time, kind: C.tab, what: C.name, min, updatedAt: '' });
    save(true);
  }
  // let the last bell ring out, then let the device rest
  const silent = () => { C.ctx.close(); if (!CALM || CALM === C) window.api.calmOff(); }; // not if the next one has started
  if (done) setTimeout(silent, 7000); else silent();
  if (C.sound || (C.guide && C.guide.quietEnd) || (!done && min < 1)) { closeCalm(); return; } // nobody wants a question when falling asleep
  C.el.innerHTML = `<div class="calm-done"><div class="call-face">🌿</div><h2>${done ? 'Well done' : 'That counts too'}</h2><p class="sub">${minutesWord(Math.max(1, Math.round(min)))} of quiet</p>
    <button class="btn primary" id="calmClose">Done</button><button class="btn" id="calmWrite">✍️ Write a few lines</button></div>`;
  $('#calmClose', C.el).onclick = () => closeCalm();
  $('#calmWrite', C.el).onclick = () => closeCalm(() => pickNotebookThen(newEntry));
}
function closeCalm(then) {
  const C = CALM; if (!C) return;
  CALM = null; window.__callBack = null; window.__calmTick = null; C.el.remove();
  if (C.lockAfter) { save(true).then(() => window.api.lockNow()); return; }
  if (S.view.name === 'calm' || S.view.name === 'home') go(S.view);
  if (then) then();
}
// The journal should lock by now, but a session is running: its screen covers the journal, so lock when it closes.
function calmHoldsLock() { if (!CALM) return false; CALM.lockAfter = true; return true; }
