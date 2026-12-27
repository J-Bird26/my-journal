/* My Journal - ChatGPT (OpenAI) as the AI, for people who pick it in Settings > AI.
   Shared by the Windows and Android apps. Uses the OpenAI Responses API with the person's own API key. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OpenAICore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DEFAULT_MODEL = 'gpt-6.2-astra';
  const URL = 'https://api.openai.com/v1/responses';

  function textOf(j) {
    if (typeof j.output_text === 'string' && j.output_text) return j.output_text;
    const parts = [];
    for (const item of j.output || []) {
      if (item.type !== 'message') continue;
      for (const c of item.content || []) {
        if (c.type === 'output_text' && c.text) parts.push(c.text);
        if (c.type === 'refusal') return 'ChatGPT could not help with this entry. You can keep writing, or try again later.';
      }
    }
    return parts.join('\n').trim();
  }

  // P = JournalPrompts. fetchFn = fetch (PC) or the phone's bridge fetch.
  async function run(fetchFn, apiKey, model, P, task, input) {
    if (!apiKey) throw new Error('Add your ChatGPT (OpenAI) API key in Settings > AI first.');
    const t = P.TASKS[task];
    input = input || {};
    const body = {
      model: String(model || '').trim() || DEFAULT_MODEL,
      instructions: P.systemFor(input.persona),
      input: t.build(input),
      reasoning: { effort: t.effort },
      // reasoning tokens count toward this limit, so leave room
      max_output_tokens: t.maxTokens * 3,
      store: false
    };
    let r;
    try {
      r = await fetchFn(URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey }, body: JSON.stringify(body) });
    } catch (_) { throw new Error('Could not reach ChatGPT. Check your internet connection.'); }
    let j = null;
    try { j = await r.json(); } catch (_) {}
    if (!r.ok) {
      const msg = (j && j.error && j.error.message) || ('HTTP ' + r.status);
      if (r.status === 401) throw new Error('ChatGPT did not accept your API key. Please check it in Settings > AI.');
      if (r.status === 403) throw new Error('Your OpenAI account cannot use this model. Check billing on the OpenAI platform. (' + msg + ')');
      if (r.status === 404) throw new Error('OpenAI does not know the model "' + body.model + '". Change it in Settings > AI. (' + msg + ')');
      if (r.status === 429) throw new Error('ChatGPT is busy right now (or your credit ran out). Please try again in a minute.');
      throw new Error('ChatGPT error ' + r.status + ': ' + msg);
    }
    const text = textOf(j || {});
    if (!text) throw new Error('ChatGPT sent back an empty answer. Please try again.');
    return text;
  }

  return { run, DEFAULT_MODEL, textOf };
});
