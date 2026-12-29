/* My Journal - "Talk it out": a voice call with your AI companion.
   It asks a question out loud, you answer by talking, and when you hang up it writes the entry in your words.
   Your words go to the AI you chose in Settings > AI (Claude, ChatGPT or Gemini), the same as reflections. Symptoms and
   Littlebird are never part of it. Nothing is saved until the call ends. */
let CALL = null;
const callApi = { turn: (p) => window.api.aiCall(p), entry: (p) => window.api.aiCallEntry(p) };

function callWhen() {
  const d = new Date(), hr = d.getHours();
  const part = hr < 5 ? 'late night' : hr < 12 ? 'morning' : hr < 17 ? 'afternoon' : hr < 21 ? 'evening' : 'night';
  return d.toLocaleDateString(undefined, { weekday: 'long' }) + ' ' + part;
}
function callGuide(nb) {
  if (nb.routine && nb.routine.questions && nb.routine.questions.length) return nb.routine.questions.slice(0, 14);
  return (nb.prompts || []).slice(0, 6);
}
function callPersona() {
  const list = JournalPrompts.PERSONAS;
  return list.find(p => p.id === S.data.settings.aiPersona) || list[0];
}

async function startCall(nbId) {
  if (CALL) return;
  if (!(await aiHasKey())) { claudeSetupNeeded(); return; }
  const nb = nbById(nbId) || S.data.notebooks[0];
  const phone = Speech.phone();
  const persona = callPersona();
  const C = CALL = {
    nb, persona, guide: callGuide(nb), turns: [], started: Date.now(), ended: false, busy: false,
    listenByPhone: !!(phone && phone.available()), muted: false, speaker: Speech.speakerOn(),
    heard: '', partial: '', quiet: 0, sendTimer: null, winH: false, off: null
  };
  const el = h(`<div id="callScreen" class="call-screen" role="dialog" aria-label="Voice call">
    <div class="call-top"><span>📞 ${esc(nb.name)}</span><span id="cTimer">0:00</span></div>
    <div class="call-avatar" id="cAvatar"><div class="call-face">${persona.emoji}</div></div>
    <h2 class="call-name">${esc(persona.name)}</h2>
    <p class="call-status" id="cStatus">Calling…</p>
    <div class="call-caption" id="cAi"></div>
    <div class="call-me" id="cMe"></div>
    <div class="call-type ${C.listenByPhone ? 'hidden' : ''}" id="cTypeBox">
      <textarea id="cAns" rows="3" placeholder="${C.listenByPhone ? 'Type your answer…' : 'Press Windows key + H and talk, or type. It sends when you pause.'}"></textarea>
      ${S.platform === 'android' ? '' : '<label class="check small"><input type="checkbox" id="cAuto" checked> Send when I pause</label>'}
    </div>
    <div class="call-actions">
      <button class="call-btn" id="cMic"><span>🎤</span><small>${C.listenByPhone ? 'Mute' : 'Voice typing'}</small></button>
      <button class="call-btn" id="cSpk"><span>${C.speaker ? '🔊' : '🔇'}</span><small>${C.speaker ? 'Speaker on' : 'Speaker off'}</small></button>
      <button class="call-btn" id="cDone"><span>➤</span><small>Done talking</small></button>
      <button class="call-btn end" id="cEnd"><span>📞</span><small>End and save</small></button>
    </div>
    <p class="note call-note">Your words go to ${esc(aiName())} so it can answer, like reflections. Nothing is saved until you end the call.</p>
    ${C.listenByPhone ? '<button class="btn ghost small call-typebtn" id="cTypeBtn">⌨️ Type instead</button>' : ''}
  </div>`);
  document.body.appendChild(el);
  C.el = el;
  C.timer = setInterval(() => { const s = Math.floor((Date.now() - C.started) / 1000); $('#cTimer', el).textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
  window.__callBack = () => { endCall(); return true; };

  if (phone) C.off = phone.on(onPhoneSpeech);
  $('#cMic', el).onclick = toggleMute;
  $('#cSpk', el).onclick = () => {
    C.speaker = !C.speaker; localStorage.setItem('callSpeaker', C.speaker ? 'on' : 'off');
    if (!C.speaker) Speech.quiet();
    $('#cSpk', el).innerHTML = `<span>${C.speaker ? '🔊' : '🔇'}</span><small>${C.speaker ? 'Speaker on' : 'Speaker off'}</small>`;
  };
  $('#cDone', el).onclick = () => { if (C.retry) { const f = C.retry; C.retry = null; f(); } else sendAnswer(); };
  $('#cEnd', el).onclick = endCall;
  if ($('#cTypeBtn', el)) $('#cTypeBtn', el).onclick = () => {
    C.listenByPhone = false; if (phone) phone.stop();
    $('#cTypeBox', el).classList.remove('hidden'); $('#cTypeBtn', el).remove(); $('#cAns', el).focus();
    $('#cMic', el).querySelector('small').textContent = 'Talk instead';
    $('#cMic', el).onclick = () => { C.listenByPhone = true; $('#cTypeBox', el).classList.add('hidden'); $('#cMic', el).onclick = toggleMute; $('#cMic', el).querySelector('small').textContent = 'Mute'; listenNow(); };
  };
  const ans = $('#cAns', el);
  ans.addEventListener('input', () => armAutoSend());
  ans.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); sendAnswer(); } });
  aiSpeaks();
}

function callStatus(t, mode) {
  if (!CALL) return;
  $('#cStatus', CALL.el).textContent = t;
  CALL.el.dataset.mode = mode || '';
}

async function aiSpeaks() {
  const C = CALL; if (!C || C.ended) return;
  C.busy = true; callStatus(C.turns.length ? 'Thinking…' : 'Calling…', 'think');
  let reply;
  try {
    reply = await callApi.turn(aiP({ notebook: C.nb.name, when: callWhen(), guide: C.guide, turns: C.turns }));
  } catch (err) {
    if (C.ended) return;
    C.busy = false;
    callStatus('Couldn\'t reach ' + aiName(), 'error');
    $('#cAi', C.el).textContent = cleanErr(err);
    C.retry = aiSpeaks; $('#cDone', C.el).innerHTML = '<span>↻</span><small>Try again</small>';
    return;
  }
  if (C.ended) return;
  $('#cDone', C.el).innerHTML = '<span>➤</span><small>Done talking</small>';
  const wrapUp = /\[END\]/i.test(reply);
  const text = String(reply || '').replace(/\[END\]/gi, '').replace(/[*_#`]/g, '').trim() || 'I\'m here. Tell me about your day.';
  C.turns.push({ who: 'ai', text });
  $('#cAi', C.el).textContent = text;
  if (C.speaker) { callStatus('Speaking…', 'speak'); await Speech.speak(text); }
  C.busy = false;
  if (C.ended) return;
  if (wrapUp) { finishCall(); return; }
  listenNow();
}

function listenNow() {
  const C = CALL; if (!C || C.ended || C.busy) return;
  C.heard = ''; C.partial = ''; C.quiet = 0;
  $('#cMe', C.el).textContent = '';
  if (C.muted) { callStatus('Muted. Tap 🎤 when you\'re ready.', 'muted'); return; }
  if (C.listenByPhone) { callStatus('Listening…', 'listen'); Speech.phone().listen(); return; }
  callStatus(S.platform === 'android' ? 'Your turn. Type your answer.' : 'Your turn. Talk (Windows key + H) or type.', 'listen');
  const ans = $('#cAns', C.el); ans.value = ''; ans.focus();
  if (S.platform !== 'android' && !C.winH) { C.winH = true; window.api.dictate(); }
}

function onPhoneSpeech(type, text) {
  const C = CALL; if (!C || C.ended || !C.listenByPhone || C.busy || C.muted) return;
  const v = Speech.phone();
  if (type === 'partial') { C.partial = text; C.quiet = 0; $('#cMe', C.el).textContent = (C.heard + ' ' + text).trim(); }
  else if (type === 'final') { C.heard = (C.heard + ' ' + text).trim(); C.partial = ''; C.quiet = 0; $('#cMe', C.el).textContent = C.heard; v.listen(); }
  else if (type.startsWith('error:')) {
    const code = type.slice(6);
    if (SILENT_ERRORS.includes(code)) {
      if (C.heard) { sendAnswer(); return; } // you paused after talking: your turn is over
      if (++C.quiet >= 5) { C.muted = true; callStatus('Paused. Tap 🎤 when you\'re ready.', 'muted'); return; }
      if (C.quiet >= 2) callStatus('Take your time… I\'m listening.', 'listen');
      v.listen();
    } else if (code === '8' || code === '11') setTimeout(() => CALL && !CALL.busy && v.listen(), 400);
    else { toast(speechErrorText(code), 7000); $('#cTypeBtn', C.el) && $('#cTypeBtn', C.el).click(); }
  }
}

function armAutoSend() {
  const C = CALL; if (!C) return;
  clearTimeout(C.sendTimer);
  const auto = $('#cAuto', C.el);
  if (!auto || !auto.checked) return;
  C.sendTimer = setTimeout(() => { if (CALL === C && !C.busy && $('#cAns', C.el).value.trim()) sendAnswer(); }, 4000);
}

function sendAnswer() {
  const C = CALL; if (!C || C.ended || C.busy) return;
  clearTimeout(C.sendTimer);
  let text;
  if (C.listenByPhone) { text = (C.heard + ' ' + C.partial).trim(); Speech.phone().stop(); }
  else text = $('#cAns', C.el).value.trim();
  if (!text) { toast('Say something first, or tap End and save.'); return; }
  C.turns.push({ who: 'me', text });
  C.heard = ''; C.partial = '';
  if (!C.listenByPhone) $('#cAns', C.el).value = '';
  $('#cMe', C.el).textContent = '';
  aiSpeaks();
}

function toggleMute() {
  const C = CALL; if (!C) return;
  if (!C.listenByPhone) { window.api.dictate(); $('#cAns', C.el).focus(); return; } // PC: open Windows voice typing again
  C.muted = !C.muted;
  $('#cMic', C.el).innerHTML = `<span>${C.muted ? '🔇' : '🎤'}</span><small>${C.muted ? 'Unmute' : 'Mute'}</small>`;
  if (C.muted) { Speech.phone().stop(); callStatus('Muted. Tap 🎤 when you\'re ready.', 'muted'); }
  else if (!C.busy) listenNow();
}

function closeCall() {
  const C = CALL; if (!C) return;
  C.ended = true; clearInterval(C.timer); clearTimeout(C.sendTimer);
  if (C.off) C.off();
  const v = Speech.phone(); if (v) v.stop();
  Speech.quiet();
  C.el.remove(); CALL = null; window.__callBack = null;
}

function endCall() {
  const C = CALL; if (!C) return;
  // keep anything said but not sent yet
  const pending = C.listenByPhone ? (C.heard + ' ' + C.partial).trim() : ($('#cAns', C.el).value || '').trim();
  if (pending) C.turns.push({ who: 'me', text: pending });
  if (!C.turns.some(t => t.who === 'me')) { closeCall(); toast('Call ended. Nothing to save.'); return; }
  finishCall();
}

function callTranscript(C) {
  const mins = Math.max(1, Math.round((Date.now() - C.started) / 60000));
  return `<details class="call-log"><summary>📞 Talked it through with ${esc(aiName())} · ${mins} min</summary>${C.turns.map(t =>
    `<p><b>${t.who === 'ai' ? esc(C.persona.name) : 'Me'}:</b> ${esc(t.text)}</p>`).join('')}</details>`;
}

function callEntryHtml(text) {
  const out = [];
  String(text || '').split(/\n\s*\n/).forEach(block => {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    let para = [];
    const flush = () => { if (para.length) out.push('<p>' + para.map(esc).join('<br>') + '</p>'); para = []; };
    lines.forEach(l => { const m = /^#{1,3}\s+(.+)$/.exec(l); if (m) { flush(); out.push('<h2>' + esc(m[1].replace(/\*+/g, '')) + '</h2>'); } else para.push(l.replace(/\*\*/g, '')); });
    flush();
  });
  return out.join('');
}

async function finishCall() {
  const C = CALL; if (!C || C.finishing) return;
  C.finishing = true; C.ended = true; clearTimeout(C.sendTimer);
  const v = Speech.phone(); if (v) v.stop();
  Speech.quiet();
  callStatus('Writing your entry…', 'think');
  $$('.call-btn', C.el).forEach(b => { b.disabled = true; });
  const transcript = callTranscript(C);
  let reply = null;
  try {
    reply = await callApi.entry(aiP({ notebook: C.nb.name, date: fmtLong(todayStr()), guide: C.guide, turns: C.turns }));
  } catch (err) {
    callStatus('Couldn\'t write the entry', 'error');
    $('#cAi', C.el).textContent = cleanErr(err);
    const act = h(`<div class="row" style="justify-content:center;margin-top:12px"><button class="btn primary">Try again</button><button class="btn">Save the conversation as it is</button></div>`);
    C.el.appendChild(act);
    act.children[0].onclick = () => { act.remove(); C.finishing = false; finishCall(); };
    act.children[1].onclick = () => { const nb = C.nb.id; closeCall(); newEntry(nb, { title: 'Talked it out · ' + fmtShort(todayStr()), html: transcript.replace('<details class="call-log">', '<details class="call-log" open>') }); };
    return;
  }
  const m = /^\s*Title:\s*(.+)\n/i.exec(reply || '');
  const title = m ? m[1].replace(/[*"]/g, '').trim().slice(0, 80) : 'Talked it out · ' + fmtShort(todayStr());
  const body = m ? reply.slice(m[0].length) : reply;
  const nbId = C.nb.id;
  closeCall();
  newEntry(nbId, { title, html: callEntryHtml(body) + transcript, byCall: true });
  toast('Your entry is ready. Change anything you like.', 4000);
}
