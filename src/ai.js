// Claude reflections. Only runs when the user presses a Claude button, using the user's own
// Claude API key (kept encrypted on this PC with Windows' own protection).
const fs = require('fs');
const path = require('path');
const Anthropic = require('@anthropic-ai/sdk').default;
const P = require('../renderer/js/shared/prompts.js');
const OpenAICore = require('../renderer/js/shared/openai-core.js');
const GeminiCore = require('../renderer/js/shared/gemini-core.js');
const { MODEL, TASKS, systemFor } = P;

let safe = null;
const keyFile = (dir, provider) => path.join(dir, provider === 'chatgpt' ? 'openai-key.bin' : provider === 'gemini' ? 'gemini-key.bin' : 'claude-key.bin');

function init(safeStorage) { safe = safeStorage; }

function readKey(dir, provider) {
  try {
    const raw = fs.readFileSync(keyFile(dir, provider));
    return safe && safe.isEncryptionAvailable() ? safe.decryptString(raw) : raw.toString('utf8');
  } catch (_) { return null; }
}
function saveKey(dir, key, provider) {
  key = String(key || '').trim();
  if (!key) { try { fs.unlinkSync(keyFile(dir, provider)); } catch (_) {} return false; }
  fs.writeFileSync(keyFile(dir, provider), safe && safe.isEncryptionAvailable() ? safe.encryptString(key) : Buffer.from(key));
  return true;
}
const hasKey = (dir, provider) => !!readKey(dir, provider);

async function run(dir, task, input) {
  input = input || {};
  if (input.provider === 'chatgpt') return OpenAICore.run(fetch, readKey(dir, 'chatgpt'), input.openaiModel, P, task, input);
  if (input.provider === 'gemini') return GeminiCore.run(fetch, readKey(dir, 'gemini'), input.geminiModel, P, task, input);
  const apiKey = readKey(dir, 'claude');
  if (!apiKey) throw new Error('Add your Claude API key in Settings > Claude first.');
  const t = TASKS[task];
  const client = new Anthropic({ apiKey });
  try {
    const resp = await client.beta.messages.create({
      model: MODEL,
      max_tokens: t.maxTokens,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: t.effort },
      system: systemFor((input || {}).persona),
      messages: [{ role: 'user', content: t.build(input || {}) }]
    });
    if (resp.stop_reason === 'refusal') return 'Claude could not help with this entry. You can keep writing, or try again later.';
    return resp.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('Claude did not accept your API key. Please check it in Settings > Claude.');
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error('Your Claude account cannot use this model yet. Check billing in the Claude Console.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('Claude is busy right now (or your credit ran out). Please try again in a minute.');
    if (e instanceof Anthropic.BadRequestError) throw new Error('Claude could not read this request: ' + e.message);
    if (e instanceof Anthropic.APIConnectionError) throw new Error('Could not reach Claude. Check your internet connection.');
    if (e instanceof Anthropic.APIError) throw new Error('Claude error ' + e.status + ': ' + e.message);
    throw e;
  }
}

module.exports = {
  init, saveKey, hasKey,
  reflect: (dir, p) => run(dir, 'reflect', p),
  patterns: (dir, p) => run(dir, 'patterns', p),
  yearSummary: (dir, p) => run(dir, 'year', p),
  tags: (dir, p) => run(dir, 'tags', p),
  askPlan: (dir, p) => run(dir, 'askPlan', p),
  ask: (dir, p) => run(dir, 'ask', p),
  week: (dir, p) => run(dir, 'week', p),
  call: (dir, p) => run(dir, 'call', p),
  callEntry: (dir, p) => run(dir, 'callEntry', p),
  test: (dir, p) => run(dir, 'test', p)
};
