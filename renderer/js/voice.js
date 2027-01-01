/* My Journal - speaking and listening.
   Phone: the phone's own speech recognizer (live dictation) and voice (window.api.voice, see Voice.java).
   Windows: Windows voice typing (Windows key + H) types into the page, and Windows voices read aloud. */
const Speech = {
  phone() { return window.api.voice && window.api.voice.native ? window.api.voice : null; },
  canListen() { const v = this.phone(); return !!(v && v.available()); },
  rate() { return Number(localStorage.getItem('callRate')) || 1; },
  speakerOn() { return localStorage.getItem('callSpeaker') !== 'off'; },
  pcVoices() { return ('speechSynthesis' in window) ? speechSynthesis.getVoices() : []; },
  pickPcVoice() {
    const vs = this.pcVoices(), want = localStorage.getItem('callVoice') || '';
    const en = vs.filter(v => /^en/i.test(v.lang));
    return vs.find(v => v.name === want) || en.find(v => /natural/i.test(v.name)) || en.find(v => /aria|jenny|zira|ava|emma/i.test(v.name)) ||
      vs.find(v => v.default) || en[0] || vs[0] || null;
  },
  // Reads text aloud; resolves when finished (or after a safety timeout).
  speak(text, slower = 1) {
    const rate = this.rate() * slower;
    text = String(text || '').trim();
    if (!text) return Promise.resolve();
    const v = this.phone();
    const guess = 4000 + text.split(/\s+/).length * 600 / rate;
    if (v) return Promise.race([v.speak(text, rate), new Promise(r => setTimeout(r, guess + 4000))]);
    if (!('speechSynthesis' in window)) return Promise.resolve();
    return new Promise(res => {
      let done = false; const fin = () => { if (!done) { done = true; res(); } };
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        const pv = this.pickPcVoice(); if (pv) u.voice = pv;
        u.rate = rate; u.onend = fin; u.onerror = fin;
        speechSynthesis.speak(u);
      } catch (_) { fin(); }
      setTimeout(fin, guess);
    });
  },
  quiet() { const v = this.phone(); if (v) v.quiet(); else if ('speechSynthesis' in window) speechSynthesis.cancel(); }
};

// Recognizer errors that just mean "nobody talked" (6 = silence, 7 = nothing understood).
const SILENT_ERRORS = ['6', '7'];
function speechErrorText(code) {
  return ({ permission: 'My Journal needs the microphone. Allow it in your phone settings (Apps > My Journal > Permissions).',
    unavailable: 'This phone has no speech recognizer. Install or turn on Google voice typing, or tap the 🎤 on your keyboard instead.',
    '1': 'Speech recognition needs the internet right now. Check your connection.', '2': 'Speech recognition needs the internet right now. Check your connection.',
    '3': 'The microphone is busy or not working.', '9': 'My Journal needs the microphone. Allow it in your phone settings.',
    '12': 'Your phone can\'t recognize speech in this language.', '13': 'Your phone\'s speech language isn\'t downloaded yet.' })[code] || 'Speech recognition stopped (' + code + ').';
}

// Puts spoken words at the caret, with a space before and a capital letter at a sentence start.
function insertSpoken(body, text, range, afterPause) {
  text = String(text || '').trim();
  if (!text) return range;
  body.focus();
  const sel = window.getSelection();
  if (range && body.contains(range.startContainer)) { sel.removeAllRanges(); sel.addRange(range); }
  else if (!body.contains(sel.anchorNode)) placeCaretAtEnd(body);
  const r = sel.getRangeAt(0);
  const pre = document.createRange(); pre.selectNodeContents(body); pre.setEnd(r.startContainer, r.startOffset);
  const before = pre.toString().replace(/ /g, ' ');
  // a pause between two dictated phrases usually ends a sentence (most phones add no punctuation)
  const addStop = afterPause && /[a-z0-9]$/i.test(before.trim()) && !/[.!?,;:]$/.test(text);
  const startOfSentence = addStop || !before.trim() || /[.!?]\s*$/.test(before) || /\n\s*$/.test(before);
  if (startOfSentence) text = text.charAt(0).toUpperCase() + text.slice(1);
  if (before && !/\s$/.test(before)) text = (addStop ? '. ' : ' ') + text;
  const after = document.createRange(); after.selectNodeContents(body); after.setStart(r.endContainer, r.endOffset);
  if (/^[^\s.,!?;:]/.test(after.toString())) text += ' ';
  document.execCommand('insertText', false, text);
  return sel.getRangeAt(0).cloneRange();
}

// Live dictation on the phone: talk and the words appear in the entry. Tap Stop when finished.
let dictation = null;
function phoneDictate(body, touch) {
  const v = Speech.phone();
  if (dictation) { dictation.stop(); return; }
  if (!v.available()) { toast(speechErrorText('unavailable'), 7000); return; }
  body.focus();
  if (!body.contains(window.getSelection().anchorNode)) placeCaretAtEnd(body);
  let range = window.getSelection().getRangeAt(0).cloneRange();
  let quiet = 0, said = false;
  const pill = h(`<div class="dictate-pill"><span class="rec-dot"></span><span class="dp-text">Listening… start talking</span><button class="btn small" type="button">Stop</button></div>`);
  document.body.appendChild(pill);
  const label = pill.querySelector('.dp-text');
  const btn = $('#dictBtn'); if (btn) btn.classList.add('on');
  const stop = () => {
    if (!dictation) return;
    dictation = null; off(); v.stop(); pill.remove();
    if (btn) btn.classList.remove('on');
  };
  const off = v.on((type, text) => {
    if (type === 'partial') { quiet = 0; label.textContent = text || 'Listening…'; }
    else if (type === 'final') { quiet = 0; range = insertSpoken(body, text, range, said); said = said || !!text; touch(); label.textContent = 'Listening…'; v.listen(); }
    else if (type.startsWith('error:')) {
      const code = type.slice(6);
      if (SILENT_ERRORS.includes(code)) { if (++quiet >= 4) { stop(); toast('Dictation stopped after a quiet spell.'); } else v.listen(); }
      else if (code === '8' || code === '11') setTimeout(() => dictation && v.listen(), 400);
      else { stop(); toast(speechErrorText(code), 7000); }
    }
  });
  pill.querySelector('button').onmousedown = (ev) => ev.preventDefault();
  pill.querySelector('button').onclick = stop;
  dictation = { stop };
  v.listen();
}
