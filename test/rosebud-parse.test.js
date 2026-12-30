// node --test test/rosebud-parse.test.js   (every entry here is made up)
const test = require('node:test');
const assert = require('node:assert');
const R = require('../renderer/js/shared/rosebud-parse.js');

const HEAD = '# 🌹 Rosebud data export\n\nExported: 2026-01-13T20:58:11.691Z\n\n---\n\n# 🌹 Rosebud entries\n\n### January 1, 2026 - January 12, 2026\n\n---\n\n';
const entry = (title, date, said, o = {}) => `## ${title}\n### ${date}\n\n#### Tags\n**Emotions:** Calm, Content\n${o.people === undefined ? '**People:** Alex, Sam Lee\n' : o.people}**Topics:** Home, Day Trips\n\n#### Reflection\n\n${o.ref || 'First part.\n\nSecond part.'}\n\n#### Entry\n\n${said}\n\n---\n\n`;
const ask = "**Rosebud:** What's on your mind?\n\n**Alex:** ";
const A = entry('🧪 A Quiet Day', 'Monday, January 12th, 2026', ask + '- One\n- Two\n    - Inside two');
const B = entry('Rain: "again"', 'Friday, January 2nd, 2026', ask + 'It rained.', { people: '' });
const REST = '# Drafts\n\n## Untitled draft\n\n**Journal day:** 2026-01-13\n\n### Draft conversation\n\n**Rosebud:** What\'s on your mind?\n\n**Alex:** A draft.\n\n---\n\n# Preferences\n\n# PREFERENCES.md\n\n## User preferences\n\nBe kind.\n\n---\n\n# Ask Rosebud reports\n\n### How was my week?\n\n**Rosebud:** ## A theme\n\nFine.\n';

test('reads title, date, tags, reflection and text, and leaves the other sections out', () => {
  const r = R.parse(HEAD + A + B + REST);
  assert.equal(r.me, 'Alex');
  assert.deepEqual(r.entries.map(e => [e.title, e.date]), [['🧪 A Quiet Day', '2026-01-12'], ['Rain: "again"', '2026-01-02']]);
  const [a, b] = r.entries;
  assert.deepEqual([a.emotions, a.people, a.topics], [['Calm', 'Content'], ['Alex', 'Sam Lee'], ['Home', 'Day Trips']]);
  assert.deepEqual(b.people, []);
  assert.equal(a.reflection, 'First part.\n\nSecond part.');
  assert.equal(R.entryHtml(a), '<ul><li>One</li><li>Two<ul><li>Inside two</li></ul></li></ul>');
  assert.equal(R.entryHtml(b), '<p>It rained.</p>');
  assert.deepEqual(r.other, ['Drafts', 'Preferences', 'Ask Rosebud reports']);
  assert.deepEqual(r.problems, []);
});

test('Windows line endings and a byte order mark change nothing', () => {
  const t = HEAD + A + B + REST;
  assert.deepEqual(R.parse('\uFEFF' + t.replace(/\n/g, '\r\n')), R.parse(t));
});

test('dates: ordinals, leap days, and dates that do not exist', () => {
  for (const [s, want] of [['Saturday, February 21st, 2026', '2026-02-21'], ['Thursday, December 11th, 2025', '2025-12-11'], ['Tuesday, March 3rd, 2026', '2026-03-03'],
    ['Thursday, February 29th, 2024', '2024-02-29'], ['Sunday, February 29th, 2026', null], ['January 1, 2026 - January 12, 2026', null]]) assert.equal(R.readDate('### ' + s), want, s);
});

test('a longer conversation keeps every turn, and Rosebud\'s questions are quotes', () => {
  const r = R.parse(HEAD + entry('Talk', 'Friday, January 2nd, 2026', ask + 'Work was long.\n\n**Rosebud:** What helped?\n\n**Alex:** A walk.\n\n**Good things:** tea') + REST);
  assert.equal(R.entryHtml(r.entries[0]), '<p>Work was long.</p><blockquote>🌹 What helped?</blockquote><p>A walk.</p><p><b>Good things:</b> tea</p>');
});

test('breaks, headings and section names typed inside an entry stay in it', () => {
  const said = ask + 'Before\n\n---\n\n# Goals\n\n## Small plan\n\nAfter';
  for (const t of [HEAD + entry('Mine', 'Monday, January 5th, 2026', said) + B + REST, HEAD + B + entry('Mine', 'Monday, January 5th, 2026', ask + 'Before\n\n# Goals\n\nAfter') + '# Goals\n\n## A goal\n\nReal goal.\n']) {
    const r = R.parse(t), e = r.entries.find(x => x.title === 'Mine');
    assert.equal(r.entries.length, 2);
    assert.match(R.entryHtml(e), /<h2>Goals<\/h2>.*After/);
    assert.doesNotMatch(R.entryHtml(e), /Real goal/);
  }
});

test('an entry whose date cannot be read is reported, not mixed into the one before', () => {
  const r = R.parse(HEAD + A + entry('Odd', 'Someday', ask + 'Lost?') + B + REST);
  assert.equal(r.entries.length, 2);
  assert.equal(r.problems.length, 1);
  assert.equal(r.problems[0].title, 'Odd');
  assert.doesNotMatch(R.entryHtml(r.entries[0]), /Lost/);
});

test('no name is assumed, and an entry from before a name change still reads right', () => {
  const r = R.parse(HEAD + A + B + entry('Old', 'Thursday, January 1st, 2026', "**Rosebud:** What's on your mind?\n\n**Al:** Hello."));
  assert.equal(r.me, 'Alex');
  assert.equal(R.entryHtml(r.entries[2]), '<p>Hello.</p>');
});

test('the last entry may run straight into the next section', () => {
  const r = R.parse(HEAD + B.replace(/\n---\n\n$/, '\n') + REST);
  assert.equal(R.entryHtml(r.entries[0]), '<p>It rained.</p>');
});

test('text is made safe, and keys tell entries of one day apart', () => {
  const r = R.parse(HEAD + entry('X', 'Friday, January 2nd, 2026', ask + '<img src=x onerror=alert(1)> 2*3*4 & **bold**') + entry('X', 'Friday, January 2nd, 2026', ask + 'Other'));
  assert.equal(R.entryHtml(r.entries[0]), '<p>&lt;img src=x onerror=alert(1)&gt; 2*3*4 &amp; <b>bold</b></p>');
  assert.notEqual(r.entries[0].key, r.entries[1].key);
});

test('another file is refused with a plain reason', () => { assert.throws(() => R.parse('# My notes\n\nHello'), /look like a Rosebud export/); });
