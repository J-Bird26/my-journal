// Test steps for the phone simulator. Writes screenshots and result.json to SIM_OUT.
const fs = require('fs');
const path = require('path');
const vault = require('../../src/vault');

module.exports = async function ({ win, OUT, DATA, MEDIA, log, errors, lastClaude, lbLog, speechQueue }) {
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const shot = async (name) => { await wait(700); fs.writeFileSync(path.join(OUT, name + '.png'), (await win.webContents.capturePage()).toPNG()); };
  const res = {};
  try {
    await wait(1500);
    res.platform = await js(`S.platform || 'not booted'`);
    res.edition = await js(`EDITION`);
    res.starter = await js(`({ nightly: S.data.notebooks[2].routine && S.data.notebooks[2].routine.name, nightlyTemplate: S.data.notebooks[2].template.slice(0, 40), gratitude: S.data.notebooks[0].template.slice(0, 40) })`);
    await shot('a1-welcome');
    await js(`$('#wName').value='Alex'; $('#wGo').click();`);
    await js(`(async () => {
      const png = new Uint8Array(await (await fetch('icon.png')).arrayBuffer());
      const img = await window.api.saveImage({ data: png, ext: 'png' });
      const [g, d, n] = S.data.notebooks;
      const texts = ['Had coffee with Mom and we laughed about old family trips. I feel really grateful for her.', 'Long day at work, but my walk outside helped me clear my head.', 'Slept well, did yoga, and finished the book I was reading.'];
      for (let i = 0; i < 20; i++) {
        const nb = [g, d, n][i % 3];
        const html = '<p>' + texts[i % 3] + '</p>' + (i === 0 ? '<img data-file="' + img + '" alt="">' : '');
        S.data.entries.push({ id: 'e' + i, notebookId: nb.id, date: addDays(todayStr(), -i), time: '08:30', title: ['Grateful for Mom', 'Busy day', 'Calm Sunday'][i % 3],
          html, text: plainText(html), mood: [5, 3, 4][i % 3], activities: [], tags: ['family'], favorite: i % 5 === 0, weather: { temp: 40, unit: 'F', label: 'Partly cloudy', icon: '⛅' }, place: 'Chicago, Illinois, US', ai: [], createdAt: '', updatedAt: '' });
      }
      await save(true); go({ name: 'home' });
    })()`);
    await shot('a2-home');
    await js(`document.querySelector('#syncTopBtn').click()`); await shot('a2b-sync-button');
    res.syncButtonHelp = await js(`!!document.querySelector('#goSync')`);
    await js(`document.querySelector('#goSync').click()`); await wait(300);
    res.syncButtonOpensBackup = await js(`S.view.name + ':' + S.view.tab`);
    await js(`go({ name: 'home' })`);
    await js(`go({ name: 'entry', id: 'e0' })`); await shot('a3-entry');
    res.photoPlain = await js(`new Promise(r => { const i = document.querySelector('#bodyEdit img'); if (!i) return r('no img'); if (i.complete) return r(i.naturalWidth > 0); i.onload = () => r(true); i.onerror = () => r(false); })`);
    await js(`document.querySelector('#shareBtn').click()`); await wait(500);
    res.sharedViaSheet = log.some(l => l.startsWith('share '));
    await js(`go({ name: 'calendar' })`); await shot('a4-calendar');
    await js(`go({ name: 'insights' })`); await shot('a5-insights');
    await js(`go({ name: 'memories' })`); await shot('a6-memories');
    // body log: an older day without levels, then tap through today's sheet
    await js(`(() => { const id = n => S.data.settings.symptoms.find(s => s.name === n).id;
      for (let i = 1; i < 21; i++) { const l = dayLogFor(addDays(todayStr(), -i)); l.symptoms = i % 2 ? [id('Headache'), id('Restless'), id('Tired')] : [id('Slept great'), id('Energetic'), id('Sweet')]; }
    })()`);
    await js(`openBodyLog(todayStr())`); await shot('a6b-body-log');
    const sym = (n) => `[...document.querySelectorAll('.body-log .sym')].find(b => b.querySelector('.sym-name').textContent === '${n}')`;
    const today = `dayLog(todayStr())`;
    res.bodyOpenSavesNothing = await js(`!${today}`);
    res.bodyUsual = await js(`[...document.querySelectorAll('.body-log .sym-grid')][2].textContent.includes('Headache')`);
    await js(`document.querySelector('#blSame').click()`);
    res.bodySame = await js(`JSON.stringify(${today}.symptoms) === JSON.stringify(dayLog(addDays(todayStr(), -1)).symptoms) && !document.querySelector('#blSame')`);
    await js(`${sym('Headache')}.click()`);
    res.bodyLevelFromOld = await js(`levelOf(${today}, symptomById('s-headache'))`);
    await js(`${sym('Headache')}.click()`);
    res.bodyLevel3 = await js(`levelOf(${today}, symptomById('s-headache'))`);
    await js(`${sym('Headache')}.click()`);
    res.bodyFourthTapOff = await js(`!${today}.symptoms.includes('s-headache') && !('s-headache' in ${today}.levels)`);
    await js(`${sym('Headache')}.click(); ${sym('Headache')}.click(); ${sym('Energetic')}.click()`);
    res.bodyOneEnergy = await js(`daySymptoms(todayStr()).filter(s => s.group === 'Energy').map(s => s.name).join()`);
    await js(`document.querySelector('.bl-group[data-g="Body"] .bl-row').click()`); await shot('a6b2-body-group');
    await js(`document.querySelector('.bl-group[data-g="Body"]').scrollIntoView()`); await shot('a6b3-body-lower');
    await js(`document.querySelector('#blCustom').click()`); await shot('a6b4-customize');
    await js(`document.querySelector('[data-hg="Skin"]').click(); document.querySelector('#blBack').click()`);
    res.bodyHidden = await js(`!document.querySelector('.bl-group[data-g="Skin"]') && S.data.settings.symptomHidden.join()`);
    await js(`document.querySelector('#blOwn').click(); document.querySelector('#symNew').value = 'Migraine'; document.querySelector('#symAdd').click()`);
    res.bodyOwn = await js(`daySymptoms(todayStr()).some(s => s.name === 'Migraine' && s.group === 'Mine')`);
    await js(`document.querySelector('#blPrev').click()`);
    res.bodyPrevDay = await js(`document.querySelector('.bl-day span').textContent + ':' + ${sym('Headache')}.classList.contains('on')`);
    await js(`document.querySelector('#blNext').click(); document.querySelector('#symDone').click()`);
    await js(`S.data.settings.theme = 'ocean'; S.data.settings.accent = '#1f4e8c'; applyLook(S.data.settings); openBodyLog(todayStr())`); await shot('a6b5-body-own-color');
    res.accentInk = await js(`getComputedStyle(document.body).getPropertyValue('--accent-ink').trim() + ' ' + inkOn('#ffd166')`);
    await js(`document.querySelector('#symDone').click(); S.data.settings.accent = ''; S.data.settings.theme = 'midnight'; applyLook(S.data.settings)`);
    await js(`go({ name: 'insights' }); document.querySelector('#symFx').scrollIntoView()`); await shot('a6b6-insights-body');
    await js(`go({ name: 'home' })`);
    res.symptomLogged = await js(`daySymptoms(todayStr()).map(s => s.name).join()`);
    await shot('a6c-home-after-log');
    // take a moment (short made-up lengths, real audio clock)
    const until = async (code, ms) => { for (let i = 0; i < ms / 100; i++) { if (await js(code)) return true; await wait(100); } return false; };
    await js(`go({ name: 'calm' })`); await shot('c1-calm-breathe');
    await js(`document.querySelector('[data-t="guided"]').click()`); await shot('c2-calm-guided');
    await js(`document.querySelector('[data-t="timer"]').click()`); await shot('c3-calm-timer');
    await js(`document.querySelector('[data-t="sounds"]').click()`); await shot('c4-calm-sounds');
    res.calmNoSideScroll = await js(`document.querySelector('#main').scrollWidth <= document.querySelector('#main').clientWidth`);
    await js(`document.querySelector('[data-t="breathe"]').click(); document.querySelector('[data-v="rain"]').click(); document.querySelector('#calmGo').click()`);
    res.calmServiceOn = log.includes('calmOn Slow down');
    await js(`window.__an = CALM.ctx.createAnalyser(); CALM.out.connect(window.__an); 1`);
    await until(`CALM.ctx.currentTime > 7.2`, 9000); await shot('c5-calm-breathing');
    res.calmBreath = await js(`document.querySelector('#calmWord').textContent`);
    res.calmSoundHeard = await js(`(() => { const d = new Float32Array(2048); __an.getFloatTimeDomainData(d); return Math.max(...d) > 0.01; })()`);
    await js(`document.querySelector('#calmPause').click()`); await wait(300);
    const t1 = await js(`CALM.ctx.currentTime`); await wait(600);
    res.calmPauseStopsClock = (await js(`CALM.ctx.currentTime`)) - t1 < 0.05;
    await js(`document.querySelector('#calmPause').click()`); await wait(300);
    res.calmBackEnds = await js(`window.__onBack()`) && await js(`!CALM && S.data.calmlogs.length === 0`);
    res.calmServiceOff = log[log.length - 1] === 'calmOff' || log.slice(-3).includes('calmOff');
    await js(`startCalm(Object.assign(calmPick(), { tab: 'timer', timerMin: 0.05, bg: '' }))`);
    res.calmFinishes = await until(`!!document.querySelector('#calmClose')`, 10000); await shot('c6-calm-done');
    res.calmLogged = await js(`S.data.calmlogs.map(c => c.kind + ' ' + c.min).join()`);
    await js(`document.querySelector('#calmClose').click()`);
    const said0 = log.filter(l => l.startsWith('speak ')).length;
    await js(`startCalm(Object.assign(calmPick(), { tab: 'guided', guided: 'pause', guidedMin: 0.2 }))`);
    await until(`CALM && CALM.ctx.currentTime > 5.5`, 8000); await shot('c7-calm-guide');
    await js(`document.querySelector('#calmPause').click()`); await wait(200);
    await js(`document.querySelector('#calmPause').click()`);
    res.calmGuideEnds = await until(`!!document.querySelector('#calmClose')`, 20000);
    res.calmGuideSaid = log.filter(l => l.startsWith('speak ')).length - said0;
    await js(`document.querySelector('#calmWrite').click()`); await wait(200);
    res.calmWriteAsks = await js(`!CALM && !document.querySelector('#modal').classList.contains('hidden')`);
    await js(`document.querySelector('#modal').classList.add('hidden')`);
    // the journal wants to lock in the middle of a session: it waits until the session closes
    await js(`window.__lock0 = window.api.lockNow; window.__locked = 0; window.api.lockNow = () => { window.__locked++; }; startCalm(Object.assign(calmPick(), { tab: 'sounds', soundsMin: 0 })); 1`);
    await wait(500); await shot('c8-calm-sound-on');
    res.calmHoldsLock = await js(`calmHoldsLock() && !!CALM && window.__locked === 0`);
    await js(`document.querySelector('#calmEnd').click()`); await wait(300);
    res.calmLocksAfter = await js(`!CALM && window.__locked === 1`);
    await js(`window.api.lockNow = window.__lock0; go({ name: 'home' })`); await shot('c9-home');
    // choose what is pinned on Home
    const cards = () => js(`[...document.querySelectorAll('#quick [data-card]')].map(c => c.dataset.card).join()`);
    const row = (id) => `document.querySelector('.he-row[data-id="${id}"]')`;
    res.homeDefault = await cards();
    await js(`document.querySelector('#homeEdit').click()`); await shot('h1-edit-home');
    await js(`${row('talk')}.querySelector('[data-off]').click(); ${row('calm')}.querySelector('[data-up]').click(); ${row('calm:sounds')}.querySelector('[data-on]').click()`);
    const nbid = await js(`S.data.notebooks[1].id`);
    await js(`${row('nb:' + nbid)}.querySelector('[data-on]').click(); ${row('routine')}.querySelector('[data-down]').click()`);
    await js(`document.querySelector('[data-sec="week"]').click()`); await shot('h2-edit-home-changed');
    res.homeChanged = (await cards()).replace(nbid, 'DAILY');
    res.homeWeekHidden = await js(`!document.querySelector('#weekCard')`);
    await js(`document.querySelector('#heDone').click(); S.data.settings.theme = 'ocean'; S.data.settings.accent = '#2420c4'; applyLook(S.data.settings)`); await shot('h3-home-changed');
    await js(`document.querySelector('[data-card="calm:sounds"] button').click()`);
    res.homeSoundsOpens = await js(`document.querySelector('.seg .on').textContent`);
    await js(`S.data.settings.homeCards = ['nb:gone', 'nope', 'write']; go({ name: 'home' })`);
    res.homeSkipsMissing = await cards();
    await js(`document.querySelector('#homeEdit').click(); document.querySelector('#heReset').click(); document.querySelector('#heDone').click()`);
    res.homeReset = (await cards()) === res.homeDefault && await js(`!!document.querySelector('#weekCard')`);
    await js(`S.data.settings.accent = ''; S.data.settings.theme = 'midnight'; applyLook(S.data.settings)`);
    await js(`go({ name: 'settings', tab: 'backup' })`); await shot('a7-settings-backup');

    // back button: from settings goes home
    res.backHandled = await js(`window.__onBack()`);
    res.viewAfterBack = await js(`S.view.name`);

    // Claude through the bundled SDK and the Java request helper
    await js(`window.api.aiSaveKey('sk-ant-test')`);
    await js(`S.data.settings.aiPersona = 'coach'; save(true)`);
    res.claudeReply = await js(`window.api.aiTest({ persona: 'coach' })`).catch(e => 'ERR ' + e.message);
    const c = lastClaude();
    res.claudeRequest = c && { path: c.path, beta: c.headers['anthropic-beta'], model: c.body.model, fallbacks: c.body.fallbacks, effort: c.body.output_config && c.body.output_config.effort, coach: /upbeat, energetic coach/.test(c.body.system), browserHeader: c.headers['anthropic-dangerous-direct-browser-access'] };
    await js(`go({ name: 'settings', tab: 'claude' })`); await shot('a8-settings-claude');
    await js(`go({ name: 'entry', id: 'e0' })`); await wait(300);
    await js(`claudeTags(entryById('e0'), true)`); await wait(1500);
    res.claudeTags = await js(`entryById('e0').tagClaude`);
    res.tagSymptomsNotSent = !JSON.stringify(lastClaude().body).includes('body:');
    await shot('a8b-claude-tags');

    // ChatGPT instead of Claude
    await js(`S.data.settings.aiProvider = 'chatgpt'; save(true)`);
    res.chatgptNeedsOwnKey = !(await js(`aiHasKey()`));
    await js(`window.api.aiSaveKey('sk-openai-test', 'chatgpt')`);
    res.chatgptReply = await js(`window.api.aiTest(aiP())`).catch(e => 'ERR ' + e.message);
    const o = lastClaude();
    res.chatgptRequest = o && { path: o.path, auth: o.headers.authorization, model: o.body.model, effort: o.body.reasoning && o.body.reasoning.effort, coach: /upbeat, energetic coach/.test(o.body.instructions), store: o.body.store };
    await js(`entryById('e0').tagClaudeSig = ''`);
    await js(`claudeTags(entryById('e0'), true)`); await wait(1500);
    res.chatgptTags = await js(`entryById('e0').tagClaude`);
    await js(`go({ name: 'settings', tab: 'claude' })`); await shot('a8c-settings-chatgpt');
    await js(`go({ name: 'entry', id: 'e0' })`); await shot('a8d-entry-chatgpt');
    // Gemini instead of ChatGPT
    await js(`S.data.settings.aiProvider = 'gemini'; save(true)`);
    res.geminiNeedsOwnKey = !(await js(`aiHasKey()`));
    await js(`window.api.aiSaveKey('AIza-test', 'gemini')`);
    res.geminiReply = await js(`window.api.aiTest(aiP())`).catch(e => 'ERR ' + e.message);
    const g = lastClaude();
    res.geminiRequest = g && { path: g.path, key: g.headers['x-goog-api-key'], level: g.body.generationConfig.thinkingConfig.thinkingLevel, coach: /upbeat, energetic coach/.test(g.body.systemInstruction.parts[0].text), store: g.body.store };
    await js(`entryById('e0').tagClaudeSig = ''`);
    await js(`claudeTags(entryById('e0'), true)`); await wait(1500);
    res.geminiTags = await js(`entryById('e0').tagClaude`);
    await js(`go({ name: 'settings', tab: 'claude' })`); await shot('a8e-settings-gemini');
    await js(`document.querySelector('#keyHelp').click()`); await shot('a8f-gemini-key-help');
    await js(`$('#modal').classList.add('hidden')`);
    res.chatgptKeyStillThere = await js(`window.api.aiHasKey('chatgpt')`);
    res.claudeKeyStillThere = await js(`window.api.aiHasKey('claude')`);
    await js(`S.data.settings.aiProvider = 'claude'; save(true)`);

    // Synology sync with the PC (stand-in WebDAV server on 127.0.0.1:5005, only when one is running)
    if (process.env.JOURNAL_DAV) {
      res.synConnected = await js(`window.api.synConnect({ url: 'http://127.0.0.1:5005', user: 'jess', pass: 'secret1', folder: 'home/MyJournal' })`).catch(e => 'ERR ' + e.message);
      const before = await js(`S.data.entries.length`);
      await js(`S.data.settings.sync.provider = 'synology'; S.data.settings.sync.enabled = true; save(true)`);
      await js(`syncNow(true)`); await wait(4000);
      res.synEntriesBeforeAfter = [before, await js(`S.data.entries.length`)];
      res.synGotPcEntry = await js(`S.data.entries.some(e => /Snow day/.test(e.text || ''))`);
      res.synBackup = await js(`window.api.synBackupNow()`).catch(e => 'ERR ' + e.message);
      await js(`go({ name: 'settings', tab: 'backup' })`); await shot('a9-synology');
      await js(`S.data.settings.sync.enabled = false; save(true)`);
    }

    // Littlebird: sign in, reflection looks things up, send an entry
    res.lbSignIn = await js(`window.api.lbSignIn()`).catch(e => 'ERR ' + e.message);
    res.lbTools = await js(`window.api.lbTools()`).catch(e => 'ERR ' + e.message);
    await js(`go({ name: 'entry', id: 'e0' })`); await wait(500);
    res.lbButtonShown = await js(`!document.querySelector('#lbBtn').classList.contains('hidden')`);
    await js(`document.querySelector('#reflectBtn').click()`); await wait(2500);
    res.lbNothingRead = !/lunch planned/.test(JSON.stringify(lastClaude().body)) && !lbLog.some(l => /search/.test(l));
    await js(`sendToLittlebird(entryById('e0'), document.querySelector('#lbBtn'))`); await wait(1500);
    res.lbSent = await js(`!!entryById('e0').lbSentAt`);
    res.lbNothingRead = res.lbNothingRead && !lbLog.some(l => /search/.test(l));
    res.lbLog = lbLog.slice();
    await js(`go({ name: 'settings', tab: 'claude' })`); await wait(600); await js(`document.querySelector('#lbTest') && document.querySelector('#lbTest').scrollIntoView({ block: 'center' })`); await shot('a10-littlebird-settings');

    // live dictation into an entry
    await js(`go({ name: 'entry', id: 'e1' })`); await wait(400); await js(`document.querySelector('#bodyEdit').focus(); placeCaretAtEnd(document.querySelector('#bodyEdit'))`);
    speechQueue.push('then we went for a walk by the lake', 'it was really peaceful');
    await js(`document.querySelector('#dictBtn').click()`); await wait(250); await shot('a11-dictating');
    await wait(1200);
    res.dictated = await js(`document.querySelector('#bodyEdit').innerText`);
    res.dictationStoppedOnSilence = await js(`!document.querySelector('.dictate-pill')`);
    res.dictationSaved = await js(`new Promise(r => setTimeout(() => r(/peaceful/.test(entryById('e1').text)), 1500))`);

    // Talk it out: a whole voice call that writes an entry
    const before = await js(`S.data.entries.length`);
    speechQueue.push('I had coffee with Mom', '', 'we laughed about old trips', '');
    await js(`go({ name: 'home' })`); await wait(300); await shot('a12-home-talk-card');
    res.talkCard = await js(`[...document.querySelectorAll('.quick-card b')].some(b => b.textContent === 'Talk it out')`);
    await js(`startCall(S.data.notebooks[2].id)`); await wait(120); await shot('a13-call-start');
    await wait(3500);
    res.callEntries = [before, await js(`S.data.entries.length`)];
    res.callEntry = await js(`(() => { const e = S.data.entries[S.data.entries.length - 1]; return { title: e.title, nb: e.notebookId === S.data.notebooks[2].id, hasHeading: e.html.includes('<h2>What went well today?</h2>'), transcript: /call-log/.test(e.html) && /I had coffee with Mom/.test(e.html) }; })()`);
    res.callSpoke = log.filter(l => l.startsWith('speak ')).slice(-3);
    res.callScreenClosed = await js(`!document.querySelector('#callScreen')`);
    res.callUsedGuide = /Prompts from my notebook/.test(JSON.stringify(lastClaude().body)) || /headings from my notebook/.test(JSON.stringify(lastClaude().body));
    res.callNoSymptoms = !/How my body felt|body:/.test(JSON.stringify(lastClaude().body));
    await shot('a14-call-entry');
    // a call screen frozen mid-conversation, for the preview
    await js(`callApi.turn = () => new Promise(() => {}); 1`);
    speechQueue.length = 0;
    await js(`startCall(S.data.notebooks[1].id).then(() => { CALL.turns.push({ who: 'ai', text: 'Hi there! How was your day today?' }); document.querySelector('#cAi').textContent = 'Hi there! How was your day today?'; document.querySelector('#cMe').textContent = 'Pretty good, I finally finished that project at work…'; callStatus('Listening…', 'listen'); })`);
    await shot('a15-call-listening');
    await js(`window.__onBack()`); await wait(300);
    res.backEndsCall = await js(`!document.querySelector('#callScreen')`);
    await js(`go({ name: 'settings', tab: 'claude' })`); await wait(500); await js(`document.querySelector('#cvTest').scrollIntoView({ block: 'center' })`); await shot('a16-voice-settings');

    // save a backup file to the phone
    await js(`go({ name: 'settings', tab: 'backup' })`); await wait(500);
    res.savedBackup = await js(`window.api.saveBackupFile()`).catch(e => 'ERR ' + e.message);
    res.savedBackupIsZip = !!res.savedBackup && fs.existsSync(path.join(OUT, String(res.savedBackup))) && fs.readFileSync(path.join(OUT, String(res.savedBackup))).subarray(0, 2).toString() === 'PK';
    await js(`document.querySelector('#saveFile').scrollIntoView({ block: 'center' })`); await shot('a9b-save-backup');

    // entries from a Rosebud export
    await js(`go({ name: 'settings', tab: 'general' })`); await js(`document.querySelector('#rbCard').scrollIntoView({ block: 'center' })`); await shot('a9c-rosebud-card');
    await js(`openRosebudFile(new File(["# 🌹 Rosebud entries\\n\\n---\\n\\n## 🌧️ Made-up day\\n### Friday, January 2nd, 2026\\n\\n#### Tags\\n**Topics:** Weather\\n\\n#### Reflection\\n\\nIt was wet.\\n\\n#### Entry\\n\\n**Rosebud:** What's on your mind?\\n\\n**Alex:** Rain all day.\\n"], 'rosebud.md'))`); await shot('a9d-rosebud-found');
    await js(`document.querySelector('#rbGo').click()`); await wait(1000);
    res.rosebud = await js(`(() => { const e = S.data.entries.find(x => x.source === 'rosebud'); return e && [e.title, e.date, e.text, e.tags, e.ai[0].by, nbById(e.notebookId).name]; })()`);
    await js(`document.querySelector('#rbSee').click()`); await wait(400); await js(`document.querySelector('.entry-card').click()`); await shot('a9e-rosebud-entry');

    // Your week and Ask your journal
    await js(`go({ name: 'home' }); document.querySelector('#weekGo').click()`); await wait(1500);
    res.week = await js(`/Coffee with Mom/.test(document.querySelector('#weekCard .ai-text').textContent) && S.data.weekrecaps.length === 1`);
    await js(`document.querySelector('#weekCard').scrollIntoView({ block: 'center' })`); await shot('a9f-week');
    await js(`{ const i = document.querySelector('.ask-input'); i.value = 'When did I last feel this way?'; i.form.requestSubmit(); } 1`); await wait(1500); await shot('a9g-ask');
    res.ask = await js(`[S.view.name, document.querySelectorAll('.cite').length]`);
    await js(`go({ name: 'home' })`);

    // PDF through Android print
    await js(`exportEntriesPdf ? exportEntriesPdf([S.data.entries[0]], 'Test') : null`).catch(e => { res.pdfErr = String(e); });
    await wait(500);
    res.printCalled = log.some(l => l.startsWith('print '));

    // encryption made on the phone must open on the PC (same format)
    const r = await js(`window.api.enableLock({ secret: '2468', hint: 'even' })`);
    const lock = JSON.parse(fs.readFileSync(path.join(DATA, 'lock.json'), 'utf8'));
    const k = vault.unwrap('2468', lock.pass);
    const k2 = vault.unwrap(vault.normRecovery(r.recovery), lock.rec);
    const raw = fs.readFileSync(path.join(DATA, 'journal.json'));
    res.pcCanOpenPhoneJournal = !!k && k2 && k.equals(k2) && JSON.parse(vault.open(k, raw).toString()).entries.length >= 20;
    const imgName = fs.readdirSync(MEDIA)[0];
    res.photoEncrypted = fs.readFileSync(path.join(MEDIA, imgName)).subarray(0, 5).toString() === 'JENC1';
    res.pcCanOpenPhonePhoto = vault.open(k, fs.readFileSync(path.join(MEDIA, imgName))).subarray(1, 4).toString() === 'PNG';
    res.plainLeak = raw.toString('latin1').includes('Grateful');


    await js(`window.api.lockNow()`); await wait(2000); await shot('a9-locked');
    await js(`document.querySelector('#pinInput').value = '1111'; document.querySelector('#lockForm').requestSubmit()`); await wait(2500);
    res.wrongStaysLocked = await js(`!S.data`);
    await js(`document.querySelector('#pinInput').value = '2468'; document.querySelector('#lockForm').requestSubmit()`); await wait(3000);
    res.unlockedEntries = await js(`S.data && S.data.entries.length`);
    await js(`go({ name: 'entry', id: 'e0' })`); await shot('a10-unlocked-entry');
    res.photoLoadsEncrypted = await js(`new Promise(r => { const i = document.querySelector('#bodyEdit img'); if (!i) return r('no img'); if (i.complete) return r(i.naturalWidth > 0); i.onload = () => r(true); i.onerror = () => r(false); })`);

    // leaving the app for 2 minutes locks it; a quick photo pick does not
    await js(`window.__onForeground(5000, false)`); await wait(300);
    res.stillOpenAfterShortAway = await js(`!!S.data`);
    await js(`window.__onForeground(200000, true)`); await wait(300);
    res.stillOpenAfterPurposefulAway = await js(`!!S.data`);
    await js(`window.__onForeground(200000, false)`); await wait(2500);
    res.lockedAfterLongAway = await js(`!S.data`);

    res.recoveryUnlock = await js(`window.api.unlock({ secret: ${JSON.stringify(r.recovery.toLowerCase())}, recovery: true }).then(x => x.ok)`);

    // turn encryption off again
    await js(`location.reload()`); await wait(2500);
    await js(`document.querySelector('#pinInput').value = '2468'; document.querySelector('#lockForm').requestSubmit()`); await wait(3000);
    await js(`window.api.disableLock()`);
    res.decryptedAgain = fs.readFileSync(path.join(DATA, 'journal.json')).subarray(0, 1).toString() === '{';
    res.reminderCalls = log.filter(l => l.startsWith('reminders')).length;
    res.barColor = log.filter(l => l.startsWith('bar')).slice(-1)[0];
    res.ready = log.includes('ready');

    // a journal locked on the PC opens on the phone
    const pcKey = vault.randomKey();
    const journal = JSON.parse(fs.readFileSync(path.join(DATA, 'journal.json'), 'utf8'));
    journal.entries[0].title = 'Written on the PC';
    fs.writeFileSync(path.join(DATA, 'journal.json'), vault.seal(pcKey, Buffer.from(JSON.stringify(journal))));
    fs.writeFileSync(path.join(DATA, 'lock.json'), JSON.stringify({ enabled: true, hint: '', pass: vault.wrap('1357', pcKey), rec: vault.wrap('AAAA-BBBB', pcKey), updatedAt: new Date().toISOString() }));
    await js(`location.reload()`); await wait(2500);
    await js(`document.querySelector('#pinInput').value = '1357'; document.querySelector('#lockForm').requestSubmit()`); await wait(3000);
    res.phoneOpensPcJournal = await js(`S.data && S.data.entries.some(e => e.title === 'Written on the PC')`);
  } catch (e) { res.crash = String(e.stack || e); }
  res.errors = errors;
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(res, null, 2));
};
