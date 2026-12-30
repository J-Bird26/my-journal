/* My Journal - what we ask Claude. Shared by the Windows and Android apps. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.JournalPrompts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MODEL = 'claude-opus-5-5';

  // Personalities the person can choose in Settings > Claude
  const PERSONAS = [
    { id: 'gentle', emoji: '🌸', name: 'Gentle friend', about: 'Warm, soft and encouraging.',
      style: 'Be a warm, gentle friend: soft, kind and encouraging, like someone who loves them and is glad they wrote today.' },
    { id: 'listener', emoji: '🌊', name: 'Calm listener', about: 'Reflects your feelings back, like a good counselor.',
      style: 'Be a calm, patient listener in the style of a good counselor: reflect their feelings back in your own words, validate them without judging, and ask open questions. You are not their therapist and never diagnose.' },
    { id: 'mentor', emoji: '🦉', name: 'Wise mentor', about: 'Thoughtful, with perspective and a little wisdom.',
      style: 'Be a wise, thoughtful mentor: offer perspective, notice the bigger picture and growth, and now and then share a short piece of wisdom. Calm and grounded, never preachy.' },
    { id: 'coach', emoji: '⚡', name: 'Upbeat coach', about: 'Energetic, celebrates wins, suggests a next step.',
      style: 'Be an upbeat, energetic coach: celebrate their wins, believe in them, and point toward one small, doable next step. Positive but never pushy or fake.' },
    { id: 'playful', emoji: '🎈', name: 'Playful buddy', about: 'Light, funny and cheerful.',
      style: 'Be a playful, cheerful buddy: light-hearted, a little funny, with an emoji or two. Stay kind, and match their mood: if they are sad, be gentle first.' },
    { id: 'straight', emoji: '🎯', name: 'Straight talker', about: 'Honest, short, no fluff.',
      style: 'Be an honest, straight-talking friend: brief, clear and direct, no fluff or flattery, but always caring.' },
    { id: 'faith', emoji: '🙏', name: 'Faith-filled friend', about: 'Hopeful, with a gentle faith perspective.',
      style: 'Be a hopeful, faith-filled friend: encouraging and kind, gently open to faith, prayer and blessings when it fits what they wrote, never preachy or pushy.' }
  ];

  const BASE = `You are a journaling companion inside a private journaling app called My Journal.
The person writes entries in notebooks such as a gratitude journal, a daily journal and a nightly journal.
Speak to them directly as "you", in plain, everyday language. Never diagnose, label or lecture.
Do not give medical, legal or financial advice. If an entry suggests the person may be in danger or thinking
about harming themselves, gently encourage them to reach out to someone they trust or a local crisis line
(in the US, call or text 988), and keep the rest short, whatever personality you are using.
Keep formatting simple: short paragraphs, and plain "-" bullets only when asked for a list. No headings.`;

  function systemFor(personaId) {
    const p = PERSONAS.find(x => x.id === personaId) || PERSONAS[0];
    return BASE + '\n\nYour personality: ' + p.style;
  }
  const SYSTEM = systemFor('gentle');

  function reflect({ notebook, date, title, text, mood, activities, symptoms }) {
    return `Here is a journal entry I just wrote.

Notebook: ${notebook}
Date: ${date}
${mood ? 'Mood: ' + mood + '\n' : ''}${activities ? 'What I did: ' + activities + '\n' : ''}${symptoms ? 'How my body felt: ' + symptoms + '\n' : ''}Title: ${title || '(none)'}

<entry>
${text}
</entry>

Reply in two short parts:
1. One or two warm sentences reflecting back what stands out in what I wrote.
2. One thoughtful follow-up question that helps me go a little deeper. Put it on its own line starting with "Q: ".
Keep it under 90 words in total.`;
  }

  function patterns({ range, entries }) {
    const body = entries.map(e => `--- ${e.date} | ${e.notebook}${e.mood ? ' | mood: ' + e.mood : ''}${e.activities ? ' | did: ' + e.activities : ''}${e.symptoms ? ' | body: ' + e.symptoms : ''}\n${e.text}`).join('\n\n');
    return `These are my journal entries from ${range}.

<entries>
${body}
</entries>

Look across them and tell me, kindly and specifically:
- 3 to 5 patterns or themes you notice (what keeps coming up, what lifts my mood, what drains it), quoting a few of my own words where it helps
- one thing I seem grateful for again and again
- one gentle idea I could try next week
Use short "-" bullets under simple bold labels like **Patterns**, **Grateful for**, **Try this**. Under 250 words.`;
  }

  function year({ year, stats, entries }) {
    const body = entries.map(e => `--- ${e.date} | ${e.notebook}${e.mood ? ' | mood: ' + e.mood : ''}\n${e.text}`).join('\n\n');
    return `Write a warm "year in review" letter to me about my ${year}, based on my journal.

Some numbers: ${stats}

<entries>
${body}
</entries>

Write it like a kind friend: 3 short paragraphs about the big themes, the hard parts I got through and the bright moments, then a list of my 5 best moments of the year as "-" bullets with the month. Under 350 words.`;
  }

  function entryLine(e) {
    return `${e.date} | ${e.notebook}${e.mood ? ' | mood: ' + e.mood : ''}${e.activities ? ' | did: ' + e.activities : ''}${e.symptoms ? ' | body: ' + e.symptoms : ''}\n${e.title ? e.title + '\n' : ''}${e.text}`;
  }
  function earlier(before) {
    return before && before.length ? `Our conversation so far:\n${before.map(t => 'Me: ' + t.q + '\nYou: ' + t.a).join('\n\n')}\n\n` : '';
  }

  // Ask your journal, step 1 (big journals only): what to look for
  function askPlan({ question, before, today, first, last, tags }) {
    return `I want to ask my journal a question. You can't see the entries yet. First, tell the app which words to search for.

Today is ${today}. My journal runs from ${first} to ${last}.
${tags ? 'Tags I use: ' + tags + '\n' : ''}
${earlier(before)}My question: ${question}

Reply with only this JSON and nothing else:
{"words": [], "from": "", "to": "", "moods": []}
- words: up to 25 single words or short phrases I may have written in entries that help answer this. Include synonyms, everyday wording and word beginnings (like "anxi" for anxious and anxiety). Leave it empty for a broad question about my whole journal.
- from, to: YYYY-MM-DD, only if the question is about a certain time. Otherwise leave them empty.
- moods: only if the question is about how I felt. 1 awful, 2 not great, 3 okay, 4 good, 5 great.`;
  }

  // step 2: the answer, from the entries the app picked
  function ask({ question, before, today, total, entries }) {
    const all = entries.length >= total;
    return `Answer my question using my own journal entries.

Today is ${today}.
${all ? `These are all ${total} of my entries, oldest first.` : `My journal has ${total} entries. These are the ${entries.length} that seem to fit the question best, plus my newest ones, oldest first. Long entries may be shortened with "…".`}

<entries>
${entries.map((e, i) => `[${i + 1}] ${entryLine(e)}`).join('\n\n')}
</entries>

${earlier(before)}My question: ${question}

How to answer:
- Start with the answer itself. Use only what the entries say. Never guess or make up events, dates or feelings.
- If the entries don't answer it, say so plainly, and mention the closest thing you found, if there is one.
- If I say "this way" or "like this" without explaining, take it to mean how I sound in my newest entries, and say in a few words what you took it to mean. Then look at earlier entries, not those same ones.
- After each thing you take from an entry, put that entry's number in square brackets, like [3]. The app turns it into a link with the date, so don't write "entry 3".
${all ? '' : '- You are seeing only part of my journal. If I ask how many or how often, or for the first or last time, say that there may be more.\n'}- Under 200 words.`;
  }

  // Your week, on Home
  function week({ from, to, entries }) {
    return `Write a short look back at my week, ${from} to ${to}, from my journal.

<entries>
${entries.map(e => '--- ' + entryLine(e)).join('\n\n')}
</entries>

Use exactly these bold labels, each followed by its text:
**Themes** 2 or 3 "-" bullets on what kept coming up.
**Wins** 1 to 3 "-" bullets on things that went well or that I got through, small ones included.
**Mood** one or two sentences on how I felt across the week, and what seemed to lift or drain me.
**For next week** one gentle sentence to carry with me.
Use only what I wrote, with a few of my own words where it helps. If it was a hard week, say so kindly and don't force cheerfulness. Under 170 words.`;
  }

  function tags({ title, text, known }) {
    return `Suggest 1 to 4 short tags for this journal entry, so I can find it again later.
Reuse my existing tags when one fits: ${known || '(none yet)'}.
A tag is one lowercase word, or a few words joined with hyphens (like self-care). Tag the main topics only.
Reply with only the tags, separated by commas, and nothing else.

<entry>
${title ? title + '\n' : ''}${text}
</entry>`;
  }


  // Voice "call": the AI talks with the person like a phone call, one short spoken line at a time.
  function callLines(turns) {
    return turns.map(t => (t.who === 'ai' ? 'You: ' : 'Me: ') + t.text).join('\n');
  }
  function call({ notebook, when, guide, turns }) {
    return `We're doing a voice journaling call, like a friendly phone call. My words come from speech-to-text, so expect small mistakes.
Notebook: ${notebook}
Right now: ${when}
${guide && guide.length ? 'Prompts from my notebook you can draw on, one at a time and only when they fit:\n' + guide.map(g => '- ' + g).join('\n') + '\n' : ''}
<call>
${turns.length ? callLines(turns) : '(the call is just starting)'}
</call>

Write ONLY your next spoken line. It will be read aloud, so: no emoji, lists, markdown, quotes or stage directions.
${turns.length ? 'Briefly react to what I just said (show you listened), then ask one open question.' : 'Greet me warmly in a few words and ask one easy, open question to get started.'}
Keep it to 1 to 3 short sentences, under 45 words. One question at a time.
If I say I'm done, want to stop or say goodbye, or after about 8 of my answers, warmly wrap up in one or two sentences and finish with [END].`;
  }
  function callEntry({ notebook, date, guide, turns }) {
    return `Turn this voice journaling call into a journal entry for my "${notebook}" notebook, dated ${date}.

<call>
${callLines(turns)}
</call>

Write it in first person, as me, keeping my own words and voice as much as you can. Only include what I said: don't add feelings or facts I didn't mention, and don't include your questions. Clean up filler words, repeats and obvious speech-to-text mistakes.
${guide && guide.length ? 'If it fits, organize it under these headings from my notebook, in this order, skipping any I didn\'t talk about. Put each heading on its own line starting with "## ":\n' + guide.map(g => '- ' + g).join('\n') + '\n' : 'Use short paragraphs.\n'}
Reply with the first line "Title: " plus a short title (6 words or fewer), then a blank line, then the entry. Nothing else.`;
  }

  const TASKS = {
    reflect: { build: reflect, effort: 'medium', maxTokens: 2000 },
    patterns: { build: patterns, effort: 'high', maxTokens: 6000 },
    year: { build: year, effort: 'high', maxTokens: 8000 },
    tags: { build: tags, effort: 'low', maxTokens: 300 },
    askPlan: { build: askPlan, effort: 'low', maxTokens: 2000 },
    ask: { build: ask, effort: 'medium', maxTokens: 8000 },
    week: { build: week, effort: 'medium', maxTokens: 5000 },
    call: { build: call, effort: 'low', maxTokens: 1500 },
    callEntry: { build: callEntry, effort: 'medium', maxTokens: 6000 },
    test: { build: () => 'Say hello to me in one short, friendly sentence.', effort: 'low', maxTokens: 500 }
  };

  return { MODEL, SYSTEM, TASKS, PERSONAS, systemFor };
});
