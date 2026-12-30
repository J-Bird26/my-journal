/* My Journal - reads a Rosebud export (one big Markdown file) and finds the journal entries in it.
   Only the entries are read. Drafts, goals, intentions, preferences and reports are counted, so the person can be
   told they were left out. This only turns the file into plain items; rosebud.js adds them to the journal.

   An entry in the file:   ## 🧪 Title
                           ### Monday, January 12th, 2026
                           #### Tags        (**Emotions:** a, b   **People:** …   **Topics:** …)
                           #### Reflection  (written by Rosebud's AI)
                           #### Entry       (**Rosebud:** question   **Alex:** answer, one or more turns)
   People can type "---", "# Goals" or bold words in their own entries, so none of those alone ends an entry. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RosebudImport = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const DEFAULT_PROMPT = /^what['’]s on your mind\??$/i;
  const SECTIONS = ['drafts', 'goals', 'intentions', 'preferences', 'preferences.md', 'weekly reports', 'ask rosebud reports', 'journey reports', 'year in review reports'];
  const isBreak = (l) => /^---\s*$/.test(l);

  // "### Wednesday, January 2nd, 2026" -> "2026-01-02", or null
  function readDate(line) {
    const m = /^###\s+(?:\p{L}+,\s*)?(\p{L}+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\s*$/iu.exec(line || '');
    if (!m) return null;
    const mo = MONTHS.indexOf(m[1].toLowerCase()) + 1, d = Number(m[2]), y = Number(m[3]);
    if (!mo || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null;
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  function trimBlank(lines) {
    let a = 0, b = lines.length;
    while (a < b && !lines[a].trim()) a++;
    while (b > a && !lines[b - 1].trim()) b--;
    return lines.slice(a, b);
  }
  const label = (l) => { const m = /^\*\*([^*\n]{1,60}):\*\*(?:\s(.*)|)$/.exec(l); return m ? { who: m[1].trim(), rest: m[2] || '' } : null; };
  const isRosebud = (who) => who.toLowerCase() === 'rosebud';

  // who answers Rosebud's first question in this entry (null when nobody does)
  function answerer(lines) {
    let asked = false;
    for (const l of lines) {
      const t = label(l);
      if (!t) { if (!asked && l.trim()) return null; continue; }
      if (!isRosebud(t.who)) return t.who;
      asked = true;
    }
    return null;
  }

  function readTurns(lines, me) {
    const own = answerer(lines);
    const names = new Set([me]);
    // the name on the account may have changed over the years, so an entry without the usual name uses its own
    if (own && !lines.some(l => { const t = label(l); return t && t.who === me; })) names.add(own);
    const turns = [];
    for (const l of lines) {
      const t = label(l);
      if (t && (isRosebud(t.who) || names.has(t.who))) turns.push({ rosebud: isRosebud(t.who), lines: [t.rest] });
      else if (turns.length) turns[turns.length - 1].lines.push(l);
      else if (l.trim()) turns.push({ rosebud: false, lines: [l] });
    }
    return turns.map(t => ({ rosebud: t.rosebud, text: trimBlank(t.lines).join('\n') })).filter(t => t.text);
  }

  function hash(s) { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }

  function parse(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    const prevText = (i) => { for (let k = i - 1; k >= 0; k--) if (lines[k].trim()) return k; return -1; };
    const nextText = (i) => { for (let k = i + 1; k < lines.length; k++) if (lines[k].trim()) return k; return -1; };
    const heading = (i) => { const m = /^#\s+(.*)$/.exec(lines[i]); return m ? m[1].trim() : null; };
    const afterBreak = (i) => { const p = prevText(i); return p < 0 || isBreak(lines[p]) || heading(p) !== null; };

    const start = lines.findIndex((l, i) => /^\P{L}*rosebud entries\s*$/iu.test(heading(i) || ''));
    if (start < 0) throw new Error('This doesn\'t look like a Rosebud export. Pick the Markdown (.md) file that Rosebud gave you.');

    // 1. where does each entry start?
    const heads = [];
    for (let i = start + 1; i < lines.length; i++) {
      if (!/^##\s+\S/.test(lines[i])) continue;
      const n = nextText(i);
      const date = n > 0 ? readDate(lines[n]) : null;
      if (date) heads.push({ i, body: n + 1, date });
      // looks like an entry, but the date can't be read: report it instead of gluing it to the entry before it
      else if (n > 0 && afterBreak(i) && /^###\s/.test(lines[n]) && /^####\s+(Tags|Reflection|Entry)\s*$/i.test(lines[nextText(n)] || '')) heads.push({ i, body: n + 1, date: null });
    }

    // 2. where do the other sections start? They all come after the last entry. A known heading counts after a break,
    //    or when it's the last one with that name (the last entry may run into it); an unknown one only after a break.
    const lastHead = heads.length ? heads[heads.length - 1].i : start;
    const found = [], cuts = [];
    for (let i = lastHead + 1; i < lines.length; i++) if (heading(i) !== null) found.push({ i, name: heading(i).toLowerCase() });
    for (const f of found) {
      const last = !found.some(x => x.i > f.i && x.name === f.name);
      if (SECTIONS.includes(f.name) ? afterBreak(f.i) || last : afterBreak(f.i) && !cuts.length) cuts.push(f.i);
    }

    // 3. read each entry
    const raw = [], problems = [];
    heads.forEach((hd, k) => {
      const next = k + 1 < heads.length ? heads[k + 1].i : lines.length;
      const cut = k + 1 < heads.length ? undefined : cuts[0];
      const title = lines[hd.i].replace(/^##\s+/, '').trim();
      if (!hd.date) { problems.push({ title, line: hd.i + 1, why: 'the date couldn\'t be read' }); return; }
      let body = trimBlank(lines.slice(hd.body, cut === undefined ? next : cut));
      if (body.length && isBreak(body[body.length - 1])) body = trimBlank(body.slice(0, -1));
      const at = (name, from) => { for (let j = from; j < body.length; j++) if (new RegExp('^####\\s+' + name + '\\s*$', 'i').test(body[j])) return j; return -1; };
      const e = at('Entry', 0);
      const top = e < 0 ? body.length : e;
      const tg = at('Tags', 0), rf = at('Reflection', 0);
      const hasTags = tg >= 0 && tg < top, hasRef = rf >= 0 && rf < top;
      const tags = { emotions: [], people: [], topics: [] };
      if (hasTags) for (const l of body.slice(tg + 1, hasRef && rf > tg ? rf : top)) {
        const t = label(l), key = t && t.who.toLowerCase();
        if (t && tags[key]) tags[key] = t.rest.split(',').map(x => x.trim()).filter(Boolean);
      }
      const reflection = hasRef ? trimBlank(body.slice(rf + 1, top)).join('\n') : '';
      // no "Entry" part: keep whatever is there that isn't tags or reflection
      const said = e >= 0 ? body.slice(e + 1) : hasRef || hasTags ? [] : body;
      raw.push(Object.assign({ title, date: hd.date, line: hd.i + 1, reflection, said }, tags));
    });

    // 4. the name used most often for the answers is the person's own name in Rosebud
    const count = {};
    raw.forEach(r => { const w = answerer(r.said); if (w) count[w] = (count[w] || 0) + 1; });
    const me = Object.keys(count).sort((a, b) => count[b] - count[a])[0] || '';

    const entries = [];
    for (const r of raw) {
      const turns = readTurns(r.said, me);
      if (!turns.some(t => !t.rosebud) && !r.reflection) { problems.push({ title: r.title, line: r.line, why: 'there is no text in it' }); continue; }
      entries.push({ title: r.title, date: r.date, emotions: r.emotions, people: r.people, topics: r.topics, reflection: r.reflection, turns,
        key: r.date + '-' + hash(JSON.stringify([r.title, turns])) });
    }

    // 5. what else is in the file
    const other = {};
    cuts.forEach((c, k) => {
      const name = heading(c), end = k + 1 < cuts.length ? cuts[k + 1] : lines.length;
      const part = lines.slice(c + 1, end);
      if (!part.some(l => l.trim() && !isBreak(l))) return;
      other[/^preferences(\.md)?$/i.test(name) ? 'Preferences' : name] = true;
    });
    return { me, entries, problems, other: Object.keys(other) };
  }

  // ---------- Markdown to the journal's own HTML ----------
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const inline = (s) => esc(s).replace(/\*\*(\S(?:.*?\S)?)\*\*/g, '<b>$1</b>').replace(/(^|[^*\w])\*([^*\s](?:[^*]*[^*\s])?)\*(?![*\w])/g, '$1<i>$2</i>');

  // lists can be nested (4 spaces or a tab per level); other line breaks are kept as they are
  function mdToHtml(md) {
    const out = []; let para = [], items = [];
    const flushPara = () => { if (para.length) { out.push('<p>' + para.map(inline).join('<br>') + '</p>'); para = []; } };
    const flushList = () => {
      if (!items.length) return;
      let html = ''; const open = [];
      for (const it of items) {
        while (open.length && it.indent < open[open.length - 1].indent && open.length > 1) html += '</li></' + open.pop().kind + '>';
        const top = open[open.length - 1];
        if (!top || it.indent > top.indent + 1) { html += it.kind === 'ol' && it.n !== 1 ? `<ol start="${it.n}"><li>` : `<${it.kind}><li>`; open.push({ indent: it.indent, kind: it.kind }); }
        else if (top.kind !== it.kind) { html += `</li></${top.kind}>` + (it.kind === 'ol' && it.n !== 1 ? `<ol start="${it.n}"><li>` : `<${it.kind}><li>`); top.kind = it.kind; }
        else html += '</li><li>';
        html += it.lines.map(inline).join('<br>');
      }
      while (open.length) html += '</li></' + open.pop().kind + '>';
      out.push(html); items = [];
    };
    const flush = () => { flushPara(); flushList(); };
    const all = String(md || '').split('\n');
    all.forEach((rawLine, i) => {
      const line = rawLine.trimEnd(); let m;
      const indent = /^\s*/.exec(line)[0].replace(/\t/g, '    ').length;
      if (!line.trim()) {
        // a blank line between two bullets doesn't end the list
        const nx = all.slice(i + 1).find(l => l.trim());
        flushPara();
        if (!(items.length && nx && /^\s*([-*+]|\d+[.)])\s+\S/.test(nx))) flushList();
        return;
      }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) { flush(); out.push('<hr>'); return; }
      if ((m = /^#{1,6}\s+(.+)$/.exec(line))) { flush(); out.push('<h2>' + inline(m[1]) + '</h2>'); return; }
      if ((m = /^>\s?(.*)$/.exec(line))) { flush(); out.push('<blockquote>' + inline(m[1]) + '</blockquote>'); return; }
      if ((m = /^\s*([-*+]|\d{1,9}[.)])\s+(.+)$/.exec(line))) {
        flushPara();
        const box = /^\[([ xX])\]\s+(.*)$/.exec(m[2]), num = parseInt(m[1], 10);
        items.push({ indent, kind: isNaN(num) ? 'ul' : 'ol', n: isNaN(num) ? 1 : num, lines: [box ? (box[1] === ' ' ? '☐ ' : '☑ ') + box[2] : m[2]] });
        return;
      }
      if (items.length && indent > 0) { items[items.length - 1].lines.push(line.trim()); return; }
      flushList(); para.push(line);
    });
    flush();
    return out.join('').replace(/<\/blockquote><blockquote>/g, '<br>');
  }

  // Rosebud's usual "What's on your mind?" is left out; its other questions stay, as quotes, so a conversation makes sense
  function entryHtml(item) {
    return item.turns.map((t, i) => {
      if (!t.rosebud) return mdToHtml(t.text);
      if (i === 0 && DEFAULT_PROMPT.test(t.text.trim())) return '';
      return '<blockquote>🌹 ' + t.text.split(/\n+/).filter(l => l.trim()).map(inline).join('<br>') + '</blockquote>';
    }).join('');
  }

  return { parse, readDate, mdToHtml, entryHtml };
});
