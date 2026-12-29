// Development-only self test: seeds demo data, visits every screen, saves screenshots.
const fs = require('fs');
const path = require('path');

module.exports = async function selftest({ app, win, dataDir, renderPdf }) {
  const stripTags = (h) => String(h || '').replace(/<[^>]+>/g, '');
  const out = process.env.JOURNAL_SELFTEST;
  fs.mkdirSync(out, { recursive: true });
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const errors = [];
  win.webContents.on('console-message', (e) => { const lvl = e.level; if (lvl === 'error' || lvl === 3) errors.push(e.message); });
  win.webContents.on('render-process-gone', (_e, d) => errors.push('renderer gone ' + JSON.stringify(d)));
  const shot = async (name) => { await wait(700); const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(out, name + '.png'), img.toPNG()); };
  try {
    win.setSize(1366, 860);
    await new Promise(r => win.webContents.once('did-finish-load', r));
    await wait(1500);
    await shot('01-welcome');
    await js(`$('#wName').value='Alex'; $('#wGo').click();`);
    // seed demo data
    await js(`(async () => {
      const png = new Uint8Array(await (await fetch('icon.png')).arrayBuffer());
      const img = await window.api.saveImage({ data: png, ext: 'png' });
      const [g, d, n] = S.data.notebooks;
      const texts = ['Had coffee with Mom and we laughed about old family trips. I feel really grateful for her.', 'Long day at work, but my walk outside helped me clear my head.',
        'Slept well, did yoga, and finished the book I was reading. Feeling calm and proud.', 'Felt stressed about bills today. Talked it through with a friend and felt better.',
        'The kids made pancakes for breakfast. Sunny day, went to the park.'];
      const acts = S.data.settings.activities;
      for (let i = 0; i < 60; i++) {
        const nb = [g, d, n][i % 3];
        const date = addDays(todayStr(), -i - (i % 2));
        const t = texts[i % texts.length];
        const html = '<p>' + t + '</p>' + (i % 7 === 0 ? '<img data-file="' + img + '" alt="">' : '');
        S.data.entries.push({ id: uid(), notebookId: nb.id, date, time: '08:3' + (i % 10), title: ['Grateful for Mom', 'Busy day', 'Calm Sunday', 'Money worries', 'Pancake morning'][i % 5],
          html, text: plainText(html), mood: [5, 3, 5, 2, 4][i % 5], activities: i % 5 === 2 ? [acts[0].id, acts[1].id] : i % 5 === 3 ? [acts[16].id] : [acts[3].id],
          tags: i % 4 === 0 ? ['family'] : ['work'], favorite: i % 9 === 0, weather: { temp: 40 + i, unit: 'F', label: 'Partly cloudy', icon: '⛅' }, place: 'Chicago, Illinois, US', ai: [], createdAt: '', updatedAt: '' });
      }
      S.data.entries.push({ id: 'lastyear', notebookId: g.id, date: (new Date().getFullYear() - 1) + todayStr().slice(4), time: '09:00', title: 'A year ago today', html: '<p>Snow day!</p>', text: 'Snow day!', mood: 4, activities: [], tags: [], favorite: true, weather: null, place: null, ai: [] });
      S.data.settings.location = { name: 'Chicago, Illinois, US', lat: 41.85, lon: -87.65 };
      const sy = S.data.settings.symptoms.map(x => x.id);
      for (let i = 0; i < 30; i++) { const l = dayLogFor(addDays(todayStr(), -i)); l.symptoms = i % 3 === 0 ? [sy[2], sy[8], sy[13]] : i % 3 === 1 ? [sy[0], sy[4], sy[18]] : [sy[1], sy[21]]; }
      await save(true); renderSidebar(); go({ name: 'home' });
    })()`);
    await wait(800);
    await shot('02-home');
    const nbId = await js(`S.data.notebooks[0].id`);
    await js(`go({ name: 'notebook', id: '${nbId}' })`); await shot('03-notebook');
    const eid = await js(`S.data.entries.find(e => e.html.includes('<img')).id`);
    await js(`S.data.entries.find(e => e.id === '${eid}').ai = [{ text: 'It sounds like time with your mom really filled you up today.\\nQ: What is one memory from those trips you would love to relive?', at: '' }]; go({ name: 'entry', id: '${eid}' })`);
    await shot('04-entry');
    await js(`newEntry(S.data.notebooks[1].id)`); await shot('05-new-entry');
    await js(`go({ name: 'calendar' })`); await shot('06-calendar');
    await js(`go({ name: 'insights' })`); await shot('07-insights');
    await js(`document.querySelector('#main').scrollTop = 900`); await shot('07b-insights-lower');
    await js(`document.querySelector('#symFx').scrollIntoView()`); await shot('07c-insights-symptoms');
    await js(`openBodyLog(todayStr())`); await shot('24-body-log');
    await js(`$('#modal').classList.add('hidden'); go({ name: 'calendar' })`); await shot('25-calendar-symptoms');
    await js(`go({ name: 'year' })`); await shot('08-year');
    await js(`go({ name: 'onthisday' })`); await shot('09-onthisday');
    await js(`go({ name: 'search', q: 'mom' })`); await shot('10-search');
    await js(`go({ name: 'tags', tag: 'family' })`); await shot('11-tags');
    for (const t of ['look', 'reminders', 'privacy', 'backup', 'place', 'claude', 'activities']) { await js(`go({ name: 'settings', tab: '${t}' })`); await shot('12-settings-' + t); }
    await js(`startRoutine(S.data.notebooks[2].id)`); await shot('13-routine-mood');
    await js(`document.querySelector('#modalCard .mood-btn[data-v="4"]').click()`); await shot('14-routine-q');
    await js(`document.querySelector('#rAns').value = 'Finished my project!'; document.querySelector('#rNext').click(); for (let i=0;i<9;i++) { const q = document.querySelector('#rAns'); const n = document.querySelector('#rNext'); if (!q || !n) break; n.click(); }`);
    await shot('14b-routine-last');
    await js(`{ const n = document.querySelector('#rNext'); if (n) n.click(); } 1`);
    await wait(500); await shot('15-routine-entry');
    await js(`newEntry(S.data.notebooks[2].id)`); await shot('26-nightly-template');
    await js(`editNotebook(S.data.notebooks[0].id)`); await shot('16-notebook-edit');
    await js(`$('#modal').classList.add('hidden'); S.data.settings.theme = 'midnight'; applyLook(S.data.settings); go({ name: 'home' })`); await shot('17-dark-home');
    await js(`S.data.settings.theme = 'blush'; S.data.settings.entryFont = 'Caveat'; applyLook(S.data.settings); go({ name: 'entry', id: '${eid}' })`); await shot('18-blush-caveat');
    await js(`S.data.settings.theme = 'midnight'; S.data.settings.entryFont = 'Lora'; applyLook(S.data.settings); save(true); go({ name: 'memories' })`); await shot('22-memories');
    await js(`S.data.settings.theme = 'linen'; applyLook(S.data.settings); go({ name: 'home' })`); await shot('23-light-home');
    await js(`S.data.settings.theme = 'midnight'; applyLook(S.data.settings); save(true)`);
    // phone-sized window
    win.setMinimumSize(360, 500); win.setSize(412, 880); await wait(400);
    await js(`go({ name: 'home' })`); await shot('30-phone-home');
    await js(`go({ name: 'entry', id: '${eid}' })`); await shot('31-phone-entry');
    await js(`go({ name: 'calendar' })`); await shot('32-phone-calendar');
    await js(`go({ name: 'insights' })`); await shot('33-phone-insights');
    await js(`go({ name: 'settings', tab: 'claude' })`); await shot('34-phone-claude');
    win.setSize(1366, 860); await wait(400);

    // PDF
    const html = await js(`pdfShell('Test', S.data.entries.slice(0, 8).map(entryPdfHtml).join(''))`);
    fs.writeFileSync(path.join(out, 'test.pdf'), await renderPdf(html));

    // gratitude template + share to Discord (fake Discord: we catch the request here)
    await js(`newEntry(S.data.notebooks[0].id)`); await shot('27-gratitude-template');
    await js(`go({ name: 'entry', id: '${eid}' })`); await wait(300);
    const res0 = {};
    await js(`go({ name: 'entry', id: '${eid}' })`); await wait(300);
    res0.tagSuggestions = await js(`pendingSuggestions(entryById('${eid}'))`);
    await js(`document.querySelector('#tagsRow').scrollIntoView({ block: 'center' })`); await shot('30-tag-suggestions');
    await js(`document.querySelector('[data-add]').click()`);
    res0.tagAddedByTap = await js(`entryById('${eid}').tags.length`);
    res0.shareText = await js(`entryShareText(entryById('${eid}'))`);
    await js(`document.querySelector('#shareBtn').click()`); await wait(800);
    res0.shareFellBackToCopy = String(await require('electron').clipboard.readText()).slice(0, 60);
    await shot('28-share-copied');

    // Synology (WebDAV) sync and backups, against a stand-in server on 127.0.0.1:5005 (only when one is running)
    if (process.env.JOURNAL_DAV) {
      res0.synWrongPass = await js(`window.api.synConnect({ url: 'http://127.0.0.1:5005', user: 'jess', pass: 'nope', folder: 'home/MyJournal' }).then(() => false, e => /did not accept/.test(e.message))`);
      res0.synInternetHttpRefused = await js(`window.api.synConnect({ url: 'http://example.com:5005', user: 'jess', pass: 'x', folder: 'home/MyJournal' }).then(() => false, e => /https/.test(e.message))`);
      res0.synConnected = await js(`window.api.synConnect({ url: 'http://127.0.0.1:5005', user: 'jess', pass: 'secret1', folder: 'home/MyJournal' })`);
      await js(`S.data.settings.sync.provider = 'synology'; S.data.settings.sync.enabled = true; save(true)`);
      await js(`syncNow(true)`); await wait(3000);
      res0.synSynced = fs.existsSync(path.join(process.env.JOURNAL_DAV, 'home/MyJournal/My Journal Sync/journal.json'));
      res0.synLastAt = await js(`S.data.settings.sync.lastAt`);
      res0.synBackup = await js(`window.api.synBackupNow()`);
      res0.synList = (await js(`window.api.synList()`)).length;
      await js(`go({ name: 'settings', tab: 'backup' })`); await shot('35-synology-settings');
      await js(`S.data.settings.sync.enabled = false; save(true)`);
    }

    // OneDrive: sync through a plain OneDrive folder (JOURNAL_ONEDRIVE points at a stand-in folder)
    if (process.env.JOURNAL_ONEDRIVE) {
      res0.odFound = (await js(`window.api.oneDriveStatus()`)).folder;
      await js(`S.data.settings.sync.provider = 'onedrive'; S.data.settings.sync.enabled = true; save(true)`);
      await js(`go({ name: 'settings', tab: 'backup' })`); await shot('36-onedrive-settings');
      await js(`document.querySelector('#odBackup') && document.querySelector('#odBackup').click()`); await wait(800);
      res0.odBackupFolder = await js(`S.data.settings.backup.folder`);
      await js(`syncNow(true)`); await wait(3000);
      res0.odSynced = fs.existsSync(path.join(process.env.JOURNAL_ONEDRIVE, 'My Journal/My Journal Sync/journal.json'));
      res0.odMedia = fs.readdirSync(path.join(process.env.JOURNAL_ONEDRIVE, 'My Journal/My Journal Sync/media')).length;
      res0.odBackup = await js(`window.api.backupToFolder(S.data.settings.backup.folder)`).then(() => fs.readdirSync(path.join(process.env.JOURNAL_ONEDRIVE, 'My Journal Backups')).length, e => 'ERR ' + e.message);
      await js(`S.data.settings.sync.enabled = false; S.data.settings.sync.provider = ''; S.data.settings.backup.folder = ''; save(true)`);
    }

    // save a backup file (the save dialog is skipped in the test)
    await js(`go({ name: 'settings', tab: 'backup' })`); await wait(400);
    res0.saveFileButton = await js(`!!document.querySelector('#saveFile')`);

    // Gemini as the AI: settings card, its own key, and a reflection through the main process
    await js(`S.data.settings.aiProvider = 'gemini'; save(true)`);
    res0.geminiNeedsOwnKey = !(await js(`aiHasKey()`));
    await js(`window.api.aiSaveKey('AIza-test', 'gemini')`);
    res0.geminiHasKey = await js(`aiHasKey()`);
    res0.geminiBadKey = await js(`window.api.aiTest(aiP()).catch(e => e.message)`);
    await js(`go({ name: 'settings', tab: 'claude' })`); await shot('39-settings-gemini');
    await js(`document.querySelector('#aiProv [data-v="claude"]').click()`); await wait(400);
    res0.aiBackToClaude = await js(`aiName()`);

    // Talk it out on Windows: typed (or Windows voice typing) answers, sent when you pause
    await js(`window.api.aiSaveKey('sk-ant-test')`);
    await js(`window.__calls = []; localStorage.setItem('callSpeaker', 'off');
      callApi.turn = async (p) => { __calls.push(p); const n = p.turns.filter(t => t.who === 'me').length; return n >= 2 ? 'Thanks for telling me. Rest well. [END]' : n ? 'That sounds lovely. What else?' : 'Hi! How was your day?'; };
      callApi.entry = async (p) => 'Title: A calm Sunday\\n\\nI went to church and had lunch with friends.\\n\\nIt was a calm day.'; 1`);
    const before = await js(`S.data.entries.length`);
    await js(`startCall(S.data.notebooks[1].id)`); await wait(1500);
    res0.pcCallScreen = await js(`!!document.querySelector('#callScreen') && document.querySelector('#cAi').textContent`);
    await js(`{ const a = document.querySelector('#cAns'); a.value = 'I went to church this morning'; a.dispatchEvent(new Event('input')); }`);
    await shot('40-pc-call'); await wait(5500);
    res0.pcAutoSent = await js(`__calls.length >= 2 && __calls[__calls.length - 1].turns.some(t => t.text === 'I went to church this morning')`);
    await js(`{ const a = document.querySelector('#cAns'); a.value = 'Then lunch with friends'; a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); }`);
    await wait(2500);
    res0.pcCallEntry = await js(`(() => { const e = S.data.entries[S.data.entries.length - 1]; return { added: S.data.entries.length === ${before} + 1, title: e.title, transcript: /Then lunch with friends/.test(e.html) }; })()`);
    await shot('41-pc-call-entry');
    await js(`go({ name: 'settings', tab: 'claude' })`); await wait(600); await js(`document.querySelector('#cvTest').scrollIntoView({ block: 'center' })`); await shot('42-pc-voice-settings');
    res0.pcVoices = await js(`Speech.pcVoices().length`);

    // Littlebird writes into the journal through the inbox folder
    if (process.env.JOURNAL_INBOX) {
      const ib = process.env.JOURNAL_INBOX; fs.mkdirSync(ib, { recursive: true });
      const old = new Date(Date.now() - 10000);
      const put = (n, t) => { fs.writeFileSync(path.join(ib, n), t); fs.utimesSync(path.join(ib, n), old, old); };
      put('2026-12-14-083000-morning.md', '---\nnotebook: Daily\ntitle: Morning from Littlebird\nmood: 4\ntags: work\n---\n## Plan\n- Call **Mom**\n- Walk\n\nFelt rested.');
      put('2026-12-14-090000-two.json', JSON.stringify([{ notebook: 'Gratitude', body: 'Sunshine and coffee.', date: '2026-12-13' }, { body: 'A second note for the default notebook.' }]));
      put('2026-12-14-091000-append.md', '---\nnotebook: Daily\ntitle: Morning from Littlebird\nmode: append\n---\nAdded later.');
      put('bad.md', '---\nmood: 9\n---\nnope');
      put('photo.png', 'x');
      const before = await js(`S.data.entries.length`);
      await js(`checkInbox()`); await wait(2500);
      res0.inboxAdded = (await js(`S.data.entries.length`)) - before;
      res0.inboxEntry = await js(`(() => { const e = S.data.entries.find(x => x.title === 'Morning from Littlebird'); return e && { nb: (nbById(e.notebookId) || {}).name, mood: e.mood, tags: e.tags, source: e.source, appended: /Added later/.test(e.html), list: e.html.includes('<ul><li>Call <b>Mom</b></li>') }; })()`);
      res0.inboxProcessed = fs.readdirSync(path.join(ib, 'processed')).sort();
      res0.inboxFailed = fs.readdirSync(path.join(ib, 'failed')).sort();
      res0.inboxWhy = fs.existsSync(path.join(ib, 'failed', 'bad.md.why.txt')) && fs.readFileSync(path.join(ib, 'failed', 'bad.md.why.txt'), 'utf8').trim();
      res0.inboxLeftover = fs.readdirSync(ib).filter(n => !['processed', 'failed'].includes(n));
      await js(`go({ name: 'entry', id: S.data.entries.find(x => x.title === 'Morning from Littlebird').id })`); await wait(600);
      res0.inboxNoReflect = await js(`!document.querySelector('#reflectBtn') && /Littlebird wrote this entry/.test(document.querySelector('#aiArea').textContent)`);
      await shot('43-littlebird-entry');
      await js(`go({ name: 'settings', tab: 'claude' })`); await wait(800); await js(`document.querySelector('#inbOpen') && document.querySelector('#inbOpen').scrollIntoView({ block: 'center' })`); await shot('44-inbox-settings');
      // dropping a file while the app runs is noticed by the folder watcher
      put('2026-12-14-100000-later.md', '---\ntitle: Dropped while open\n---\nHello.');
      fs.utimesSync(path.join(ib, '2026-12-14-100000-later.md'), old, old);
      await wait(6000);
      res0.inboxWatched = await js(`S.data.entries.some(e => e.title === 'Dropped while open')`);
      put('2026-12-14-2148-day-in-summary.md', '---\ntarget: daily\ntitle: Day in Summary\ntags: [summary, littlebird]\n---\nA good day.');
      await js(`go({ name: 'settings', tab: 'claude' })`); await wait(800);
      await js(`document.querySelector('#inbNow').click()`); await wait(1500);
      res0.inboxCheckNow = await js(`S.data.entries.some(e => e.title === 'Day in Summary')`);
      res0.inboxWaitingAfter = await js(`window.api.inboxWaiting()`);
    }

    // 1.10.0: entries shown in Nest (files dropped into Nest's inbox folder)
    if (process.env.NEST_INBOX) {
      const nb = process.env.NEST_INBOX;
      const files = () => (fs.existsSync(nb) ? fs.readdirSync(nb).filter(n => /\.json$/.test(n)).sort() : []);
      const ops = () => files().flatMap(n => JSON.parse(fs.readFileSync(path.join(nb, n), 'utf8')));
      res0.nestOffNothing = files().length === 0;
      await js(`go({ name: 'settings', tab: 'general' })`); await wait(600);
      res0.nestCard = await js(`!!document.querySelector('#nsOn')`);
      await js(`document.querySelector('#nsOn').click()`); await wait(800); await shot('45-nest-settings');
      await wait(5500);
      const first = ops();
      res0.nestAll = first.length === await js(`S.data.entries.length`) && first.every(o => o.target === 'journal' && o.op === 'upsert');
      res0.nestNoPhotos = first.every(o => !/<img|<audio/i.test(o.body || ''));
      res0.nestPhotoCount = first.some(o => o.journal.photos > 0);
      res0.nestFields = (() => { const o = first.find(x => x.journal.mood); return !!o && !!o.journal.notebook && !!o.journal.date && Array.isArray(o.journal.tags) && 'words' in o.journal; })();
      res0.nestFileNames = files().every(n => /^\d{4}-\d{2}-\d{2}-\d{6}-journal-\d{6}\.json$/.test(n)) && !fs.readdirSync(nb).some(n => /\.tmp$/.test(n));
      // nothing changed: nothing more is sent
      const n1 = files().length;
      await js(`save(true)`); await wait(5500);
      res0.nestNoRepeat = files().length === n1;
      // one entry changed, one deleted
      const [eA, eB] = await js(`sortEntries(S.data.entries).slice(0, 2).map(e => e.id)`);
      await js(`(() => { const e = entryById('${eA}'); e.title = 'Changed for Nest'; save(true); })()`); await wait(5500);
      await js(`(() => { S.data.entries = S.data.entries.filter(e => e.id !== '${eB}'); save(true); })()`); await wait(5500);
      const later = files().slice(n1).flatMap(n => JSON.parse(fs.readFileSync(path.join(nb, n), 'utf8')));
      res0.nestChangeSent = later.some(o => o.op === 'upsert' && o.journal.id === eA && o.journal.title === 'Changed for Nest') && later.filter(o => o.op === 'upsert').length === 1;
      res0.nestDeleteSent = later.some(o => o.op === 'delete' && o.journal.id === eB);
      // only one notebook, just the start
      const n2 = files().length;
      await js(`(() => { const g = S.data.notebooks[0]; S.data.settings.nest = Object.assign(nestCfg(), { notebooks: [g.id], part: 'peek' }); save(true); })()`); await wait(5500);
      const peek = files().slice(n2).flatMap(n => JSON.parse(fs.readFileSync(path.join(nb, n), 'utf8')));
      const gid = await js(`S.data.notebooks[0].name`);
      res0.nestNotebookFilter = peek.filter(o => o.op === 'delete').length > 0 && peek.filter(o => o.op === 'upsert').every(o => o.journal.notebook === gid && o.journal.part === 'peek' && stripTags(o.body).length <= 284);
      // links from Nest
      await js(`go({ name: 'home' })`); await wait(400);
      await js(`nestOpenLink('myjournal://open?entry=' + encodeURIComponent('${eA}'))`); await wait(600);
      res0.nestOpenEntry = await js(`S.view.name === 'entry' && S.view.id === '${eA}'`);
      await js(`nestOpenLink('myjournal://open?entry=nope')`); await wait(300);
      res0.nestOpenMissing = await js(`/isn't in this journal/.test(document.querySelector('#toast').textContent)`);
      // turning it off, removing the copies from Nest
      await js(`go({ name: 'settings', tab: 'general' })`); await wait(600);
      const n3 = files().length;
      await js(`document.querySelector('#nsOn').click()`); await wait(500);
      await js(`document.querySelector('#okBtn').click()`); await wait(5500);
      const off = files().slice(n3).flatMap(n => JSON.parse(fs.readFileSync(path.join(nb, n), 'utf8')));
      res0.nestOffRemoves = off.length > 0 && off.every(o => o.op === 'delete') && await js(`Object.keys(nestSent()).length === 0`);
      fs.writeFileSync(path.join(out, 'nest-files.txt'), files().join('\n'));
    }

    // Rosebud: pick an export through the real button, see what was found, add it, pick it again, undo
    {
      const ent = (i) => `## 🧪 Made-up day ${i}\n### ${['January', 'February', 'March'][i % 3]} ${(i % 28) + 1}, ${2020 - Math.floor(i / 84)}\n\n#### Tags\n**Emotions:** Calm\n**People:** Alex, Sam\n**Topics:** Day Trips\n\n#### Reflection\n\nA made-up reflection.\n\n#### Entry\n\n**Rosebud:** What's on your mind?\n\n**Alex:** - Watered plants ${i}\n    - Even the fern\n\n---\n\n`;
      const rb = path.join(out, 'rosebud-test.md');
      fs.writeFileSync(rb, '# 🌹 Rosebud data export\n\n---\n\n# 🌹 Rosebud entries\n\n---\n\n' + Array.from({ length: 450 }, (_, i) => ent(i)).join('') + '# Goals\n\n## A goal\n\nText.\n');
      const dbg = win.webContents.debugger;
      dbg.attach('1.3');
      await dbg.sendCommand('Page.enable'); await dbg.sendCommand('DOM.enable');
      await dbg.sendCommand('Page.setInterceptFileChooserDialog', { enabled: true });
      dbg.on('message', (_e, m, p) => { if (m === 'Page.fileChooserOpened') dbg.sendCommand('DOM.setFileInputFiles', { files: [rb], backendNodeId: p.backendNodeId }); });
      const pick = async () => { await js(`go({ name: 'settings', tab: 'general' })`); await wait(400); await js(`document.querySelector('#rbPick').click()`); await wait(1800); };
      const count = () => js(`S.data.entries.length`), n0 = await count(), nb0 = await js(`S.data.notebooks.length`);
      await js(`go({ name: 'settings', tab: 'general' })`); await js(`document.querySelector('#rbCard').scrollIntoView({ block: 'center' })`); await shot('50-rosebud-settings');
      await pick(); await shot('51-rosebud-found');
      res0.rosebudFound = await js(`document.querySelector('#modalCard').innerText.replace(/\\s+/g, ' ').slice(0, 200)`);
      await js(`document.querySelector('#rbGo').click()`); await wait(1500); await shot('52-rosebud-done');
      res0.rosebudAdded = (await count()) - n0;
      await js(`document.querySelector('#rbSee').click()`); await wait(800);
      const cards = () => js(`document.querySelectorAll('.entry-card').length`);
      res0.rosebudListFirst = await cards();
      await js(`document.querySelector('.entry-more').click()`); res0.rosebudListAll = await cards();
      const e = await js(`S.data.entries.find(x => x.source === 'rosebud')`);
      res0.rosebudEntry = { html: e.html, text: e.text, tags: e.tags, ai: e.ai, date: e.date, time: e.time };
      await js(`go({ name: 'entry', id: '${e.id}' })`); await shot('53-rosebud-entry');
      await js(`{ const x = entryById('${e.id}'); x.title = 'Renamed here'; save(true); }`);
      await pick(); res0.rosebudAgain = await js(`document.querySelector('#modalCard h2').textContent`); await shot('54-rosebud-again');
      await js(`$('#modal').classList.add('hidden'); S.data.entries = S.data.entries.filter(x => x.source !== 'rosebud'); S.data.notebooks = S.data.notebooks.filter(n => n.name !== 'Rosebud'); save(true)`); await wait(500);
      await pick(); await js(`document.querySelector('#rbRef').click(); document.querySelector('#rbTopics').click(); document.querySelector('#rbPeople').click(); document.querySelector('#rbGo').click()`); await wait(1500);
      res0.rosebudChoices = await js(`(() => { const x = S.data.entries.find(x => x.source === 'rosebud'); return { tags: x.tags, ai: x.ai.length }; })()`);
      await js(`document.querySelector('#rbUndo').click()`); await wait(1000);
      res0.rosebudUndone = (await count()) === n0 && (await js(`S.data.notebooks.length`)) === nb0;
      fs.writeFileSync(rb, '# Shopping\n\nMilk'); await pick(); res0.rosebudWrongFile = await js(`document.querySelector('#modalCard p').textContent`);
      await js(`$('#modal').classList.add('hidden')`);
      dbg.detach();
    }

    // encryption round trip
    const r = await js(`window.api.enableLock({ secret: '2468', hint: 'even' })`);
    fs.writeFileSync(path.join(out, 'recovery.txt'), r.recovery);
    const raw = fs.readFileSync(path.join(dataDir(), 'journal.json'));
    const imgs = fs.readdirSync(path.join(dataDir(), 'images'));
    const imgRaw = fs.readFileSync(path.join(dataDir(), 'images', imgs[0]));
    const res = { journalEncrypted: raw.subarray(0, 5).toString() === 'JENC1', imageEncrypted: imgRaw.subarray(0, 5).toString() === 'JENC1', plainLeak: raw.toString('latin1').includes('Grateful for Mom') };
    await js(`window.api.lockNow()`); await wait(2000); await shot('19-locked');
    await js(`document.querySelector('#pinInput').value = '1111'; document.querySelector('#lockForm').requestSubmit()`); await wait(1500); await shot('20-wrong-pin');
    await js(`document.querySelector('#pinInput').value = '2468'; document.querySelector('#lockForm').requestSubmit()`); await wait(2500);
    res.unlockedEntries = await js(`S.data && S.data.entries.length`);
    await js(`go({ name: 'entry', id: '${eid}' })`); await shot('21-unlocked-entry-photo');
    res.photoLoads = await js(`new Promise(r => { const i = document.querySelector('#bodyEdit img'); if (!i) return r('no img'); if (i.complete) return r(i.naturalWidth > 0); i.onload = () => r(true); i.onerror = () => r(false); })`);
    // recovery key
    await js(`window.api.lockNow()`); await wait(2000);
    res.recoveryOk = await js(`window.api.unlock({ secret: '${r.recovery.toLowerCase().replace(/-/g, ' ')}', recovery: true }).then(x => x.ok)`);
    await wait(500);
    win.webContents.reloadIgnoringCache(); await wait(2500);
    // backup zip of encrypted data
    const bdir = path.join(out, 'backup'); fs.mkdirSync(bdir, { recursive: true });
    res.backupFile = await js(`window.api.backupToFolder(${JSON.stringify(bdir)})`);
    await js(`window.api.disableLock()`);
    res.decryptedAgain = fs.readFileSync(path.join(dataDir(), 'journal.json')).subarray(0, 1).toString() === '{';
    // the window was closed for good (not hidden), then the app is opened again from its shortcut
    const { BrowserWindow } = require('electron');
    const keep = new BrowserWindow({ show: false }); // stands in for Windows keeping the app alive by the clock
    win.destroy(); await wait(500);
    try { app.emit('second-instance'); await wait(2500); const ws = BrowserWindow.getAllWindows().filter(w => w !== keep); res.reopenAfterDestroy = ws.length === 1 && !ws[0].isDestroyed() && ws[0].isVisible(); }
    catch (e) { res.reopenAfterDestroy = 'ERR ' + e.message; }
    Object.assign(res, res0);
    res.errors = errors;
    fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(res, null, 2));
  } catch (e) {
    fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ crash: String(e.stack || e), errors }, null, 2));
  }
  app.exit(0);
};
