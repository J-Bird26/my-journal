/* My Journal - Gemini (Google) as the AI, for people who pick it in Settings > AI.
   Shared by the Windows and Android apps. Uses the Gemini API (generateContent) with the person's own
   API key, and asks Google not to keep a log of the request (store: false; newer paid projects keep one
   otherwise). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GeminiCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DEFAULT_MODEL = 'gemini-helium', BACKUP_MODEL = 'gemini-4-hydrogen';
  const BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
  // Google can leave a request waiting for minutes when a model is overloaded. After this many
  // milliseconds the other model is asked instead. Bigger jobs (patterns, year letter) think for longer.
  const LIMITS = { low: 25000, medium: 45000, high: 120000 };
  const BUSY = 'Gemini is not answering right now. Google may be overloaded. Please try again in a few minutes.';
  const REFUSED = /^(SAFETY|RECITATION|BLOCKLIST|PROHIBITED_CONTENT|SPII|MODEL_ARMOR)$/;

  const modelName = (m) => String(m || '').trim().replace(/^models\//, '') || DEFAULT_MODEL;

  function toGemini(P, task, input) {
    const t = P.TASKS[task];
    return {
      systemInstruction: { parts: [{ text: P.systemFor(input.persona) }] },
      contents: [{ role: 'user', parts: [{ text: t.build(input) }] }],
      // thinking counts toward this limit, so leave plenty of room
      generationConfig: { maxOutputTokens: t.maxTokens + (t.effort === 'high' ? 24000 : 8000), thinkingConfig: { thinkingLevel: t.effort } },
      store: false
    };
  }

  // Google's answer → { text, refused, cut }
  function read(j) {
    const cand = ((j && j.candidates) || [])[0] || {};
    const reason = String(cand.finishReason || '');
    const text = ((cand.content && cand.content.parts) || []).filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
    return { text, refused: REFUSED.test(reason) || !!(j && j.promptFeedback && j.promptFeedback.blockReason), cut: reason === 'MAX_TOKENS' };
  }

  // one try with one model → { r: the response, j: its content } or { slow: true }
  async function ask(fetchFn, apiKey, model, body, ms) {
    const stop = new AbortController(); let timer;
    const late = new Promise((res) => { timer = setTimeout(() => { res({ slow: true }); stop.abort(); }, ms); });
    const get = async () => {
      const r = await fetchFn(BASE + encodeURIComponent(model) + ':generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, body, signal: stop.signal });
      let j = null;
      try { j = await r.json(); } catch (_) {}
      return { r, j };
    };
    const got = get();
    got.catch(() => {}); // when it is late, nobody is waiting for its error any more
    try { return await Promise.race([got, late]); }
    catch (_) { throw new Error('Could not reach Gemini. Check your internet connection.'); }
    finally { clearTimeout(timer); }
  }
  const overloaded = (x) => !!x.slow || x.r.status === 429 || x.r.status >= 500;

  // P = JournalPrompts. fetchFn = fetch (PC) or the phone's bridge fetch.
  async function run(fetchFn, apiKey, model, P, task, input) {
    if (!apiKey) throw new Error('Add your Gemini API key in Settings > AI first.');
    input = input || {};
    const body = JSON.stringify(toGemini(P, task, input)), ms = LIMITS[P.TASKS[task].effort];
    let name = modelName(model);
    let x = await ask(fetchFn, apiKey, name, body, ms);
    if (overloaded(x)) {
      name = name === DEFAULT_MODEL ? BACKUP_MODEL : DEFAULT_MODEL;
      x = await ask(fetchFn, apiKey, name, body, ms);
    }
    if (x.slow) throw new Error(BUSY);
    const { r, j } = x;
    if (!r.ok) {
      const err = (j && j.error) || {}, msg = err.message || ('HTTP ' + r.status);
      if (r.status === 401 || (err.details || []).some(d => d.reason === 'API_KEY_INVALID')) throw new Error('Gemini did not accept your API key. Please check it in Settings > AI.');
      if (r.status === 403) throw new Error('Google turned this key down. If it belongs to a work or school account, its administrator may need to allow Google AI Studio. (' + msg + ')');
      if (r.status === 404) throw new Error('Google does not know the model "' + name + '". Change it in Settings > AI. (' + msg + ')');
      if (r.status === 429) throw new Error('Your Gemini key has reached its limit for now. Try again in a minute. If it keeps happening, the free limit is used up or billing needs a look in Google AI Studio.');
      if (r.status === 503 || r.status === 504) throw new Error(BUSY);
      throw new Error('Gemini error ' + r.status + ': ' + msg);
    }
    const a = read(j);
    if (a.refused) return task === 'tags' ? '' : 'Gemini could not help with this entry. You can keep writing, or try again later.';
    if (!a.text) throw new Error(a.cut ? 'Gemini ran out of room before it could answer. Please try again.' : 'Gemini sent back an empty answer. Please try again.');
    return a.text;
  }

  return { run, toGemini, read, DEFAULT_MODEL, BACKUP_MODEL, LIMITS };
});
