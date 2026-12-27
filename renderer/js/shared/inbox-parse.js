/* My Journal - reads the files Littlebird drops into the journal's inbox folder (PC only).
   One .md file (front matter + text) or one .json file (an object or a list of objects) per drop.
   Format: see journal-inbox-format.md. This only turns a file into plain items; the app adds them. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.JournalInbox = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MAX_BYTES = 1024 * 1024;
  const FIELDS = ['notebook', 'title', 'date', 'time', 'mood', 'tags', 'mode', 'body'];

  function clean(item, fallbackTitle) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Each item must be an object with fields like notebook, title and body.');
    const o = {};
    for (const k of FIELDS) if (item[k] !== undefined && item[k] !== null && item[k] !== '') o[k] = item[k];
    o.body = String(o.body || '').replace(/\r\n?/g, '\n').trim();
    if (!o.body) throw new Error('There is no text to add (the body is empty).');
    o.title = String(o.title || fallbackTitle || '').trim().slice(0, 120);
    if (o.notebook) o.notebook = String(o.notebook).trim();
    o.mode = String(o.mode || 'new').toLowerCase().trim();
    if (!['new', 'append'].includes(o.mode)) throw new Error('mode must be new or append, not "' + o.mode + '".');
    if (o.date !== undefined) { o.date = String(o.date).trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date) || isNaN(Date.parse(o.date))) throw new Error('date must look like 2026-12-14.'); }
    if (o.time !== undefined) { o.time = String(o.time).trim(); if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(o.time)) throw new Error('time must look like 18:30 (24-hour clock).'); o.time = o.time.padStart(5, '0'); }
    if (o.mood !== undefined) { const m = Number(o.mood); if (!(m >= 1 && m <= 5 && Math.round(m) === m)) throw new Error('mood must be a whole number from 1 (awful) to 5 (great).'); o.mood = m; }
    if (o.tags !== undefined) {
      const list = Array.isArray(o.tags) ? o.tags : String(o.tags).trim().replace(/^\[|\]$/g, '').split(',');
      o.tags = list.map(t => String(t).trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-')).filter(Boolean).slice(0, 12);
    }
    return o;
  }

  function frontMatter(text) {
    const m = /^﻿?---[ \t]*\n([\s\S]*?)\n---[ \t]*(\n|$)/.exec(text);
    if (!m) return { meta: {}, body: text };
    const meta = {};
    m[1].split('\n').forEach(line => {
      const l = line.replace(/\s+#.*$/, '').trim(); // allow "key: value   # comment"
      if (!l || l.startsWith('#')) return;
      const i = l.indexOf(':');
      if (i < 1) throw new Error('This front matter line has no "name: value": ' + line.trim());
      const k = l.slice(0, i).trim().toLowerCase(), v = l.slice(i + 1).trim().replace(/^["']|["']$/g, '');
      meta[k] = v;
    });
    return { meta, body: text.slice(m[0].length) };
  }

  // name: the file name; text: its contents. Returns a list of items, or throws with a plain reason.
  function parse(name, text) {
    if (typeof text !== 'string') text = String(text || '');
    if (typeof Buffer !== 'undefined' && Buffer.byteLength(text) > MAX_BYTES) throw new Error('The file is over 1 MB.');
    text = text.replace(/\r\n?/g, '\n');
    const base = String(name || '').replace(/\.[^.]+$/, '').replace(/^[\d\s_-]+/, '').replace(/[_-]+/g, ' ').trim();
    const lower = String(name || '').toLowerCase();
    if (lower.endsWith('.json')) {
      let data;
      try { data = JSON.parse(text); } catch (e) { throw new Error('This isn\'t valid JSON: ' + e.message); }
      const list = Array.isArray(data) ? data : [data];
      if (!list.length) throw new Error('The list is empty.');
      if (list.length > 200) throw new Error('Too many items in one file (the most is 200).');
      return list.map(it => clean(it, ''));
    }
    if (lower.endsWith('.md') || lower.endsWith('.txt')) {
      const { meta, body } = frontMatter(text);
      return [clean(Object.assign({}, meta, { body }), meta.title || base)];
    }
    throw new Error('Only .md and .json files can be added.');
  }

  // Small Markdown to HTML for entries: headings, bullets, numbered lists, bold, italics, paragraphs.
  function toHtml(md) {
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>');
    const out = []; let list = null, para = [];
    const flushPara = () => { if (para.length) { out.push('<p>' + para.map(inline).join('<br>') + '</p>'); para = []; } };
    const flushList = () => { if (list) { out.push('<' + list.kind + '>' + list.items.map(i => '<li>' + inline(i) + '</li>').join('') + '</' + list.kind + '>'); list = null; } };
    String(md || '').split('\n').forEach(raw => {
      const line = raw.trimEnd();
      let m;
      if (!line.trim()) { flushPara(); flushList(); return; }
      if ((m = /^#{1,6}\s+(.+)$/.exec(line))) { flushPara(); flushList(); out.push('<h2>' + inline(m[1]) + '</h2>'); return; }
      if ((m = /^\s*[-*+]\s+(?:\[[ xX]\]\s+)?(.+)$/.exec(line))) { flushPara(); if (!list || list.kind !== 'ul') { flushList(); list = { kind: 'ul', items: [] }; } list.items.push(m[1]); return; }
      if ((m = /^\s*\d+[.)]\s+(.+)$/.exec(line))) { flushPara(); if (!list || list.kind !== 'ol') { flushList(); list = { kind: 'ol', items: [] }; } list.items.push(m[1]); return; }
      flushList(); para.push(line);
    });
    flushPara(); flushList();
    return out.join('');
  }

  return { parse, toHtml, MAX_BYTES };
});
