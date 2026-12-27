/* My Journal - share one entry through the system Share menu (Discord, Messages, email…).
   Nothing is ever shared automatically: only the entry you pick, when you press Share. */
'use strict';

// entry -> plain text that reads well in chat apps (Discord shows the ** parts in bold)
function entryShareText(e) {
  const nb = nbById(e.notebookId);
  const box = document.createElement('div');
  box.innerHTML = e.html || '';
  const inline = (node) => Array.from(node.childNodes).map(n => {
    if (n.nodeType === 3) return n.nodeValue;
    if (n.nodeType !== 1) return '';
    const t = n.tagName, inner = inline(n);
    if (t === 'BR') return '\n';
    if (t === 'IMG') return '';
    if (!inner.trim()) return inner;
    if (t === 'B' || t === 'STRONG') return '**' + inner.trim() + '** ';
    if (t === 'I' || t === 'EM') return '*' + inner.trim() + '* ';
    if (['UL', 'OL', 'P', 'DIV', 'H1', 'H2', 'H3', 'BLOCKQUOTE'].includes(t)) return block(n);
    return inner;
  }).join('');
  const block = (node) => {
    const out = [];
    for (const n of Array.from(node.childNodes)) {
      if (n.nodeType === 3) { if (n.nodeValue.trim()) out.push(n.nodeValue.trim()); continue; }
      if (n.nodeType !== 1) continue;
      const t = n.tagName;
      if (t === 'H1' || t === 'H2' || t === 'H3') { const x = inline(n).trim(); if (x) out.push('\n**' + x.replace(/\*\*/g, '') + '**'); }
      else if (t === 'OL' || t === 'UL') {
        let i = 0;
        for (const li of Array.from(n.children)) {
          const x = inline(li).replace(/\n+/g, ' ').trim();
          i++;
          if (x) out.push((t === 'OL' ? i + '. ' : '• ') + x);
        }
      } else if (t === 'BLOCKQUOTE') { const x = inline(n).trim(); if (x) out.push(x.split('\n').map(l => '> ' + l).join('\n')); }
      else if (t === 'IMG') continue;
      else { const x = inline(n).replace(/[ \t]+\n/g, '\n').trim(); if (x) out.push(x); }
    }
    return out.join('\n');
  };
  const body = block(box).replace(/\n{3,}/g, '\n\n').trim();
  const head = `${nb ? nb.icon + ' ' : ''}**${nb ? nb.name : 'Journal'}** · ${fmtLong(e.date)}`;
  return head + (e.title ? '\n**' + e.title + '**' : '') + '\n\n' + body;
}

async function copyShareText(text) {
  try {
    if (window.api.copyText) await window.api.copyText(text); else await navigator.clipboard.writeText(text);
    toast('Copied. Paste it into any app.', 5000);
  } catch (_) { toast('Could not copy. Please try again.'); }
}

// the Share button on an entry
async function shareEntry(e) {
  const text = entryShareText(e);
  const title = e.title || ((nbById(e.notebookId) || {}).name || 'Journal entry');
  if (S.platform === 'android') { window.api.shareText(text, title); return; }
  if (navigator.share) {
    try { await navigator.share({ title, text }); return; }
    catch (err) { if (err && err.name === 'AbortError') return; }
  }
  copyShareText(text);
}
