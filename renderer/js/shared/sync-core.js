/* My Journal - syncing between devices through Google Drive.
   Shared by the Windows app (Node, main process) and the Android app (browser JS).
   The caller passes an "env" object with the storage, encryption and Drive helpers for its platform. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyncCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SYNC_SETTINGS = ['activities', 'name', 'location', 'autoWeather', 'tempUnit', 'aiPersona', 'symptoms', 'symptomsInAi', 'symptomHidden', 'homeCards', 'homeHide', 'autoTags', 'aiProvider', 'openaiModel', 'geminiModel', 'lbInAi', 'inboxNotebook'];
  const newer = (a, b) => String(a || '') > String(b || '');

  // Combine two copies of the journal. Newest edit wins for each entry and notebook;
  // deletions are remembered so a deleted entry doesn't come back from the other device.
  function merge(local, remote) {
    const out = JSON.parse(JSON.stringify(local));
    const deleted = Object.assign({}, remote.deleted || {}, local.deleted || {});
    for (const [id, t] of Object.entries(remote.deleted || {})) if (newer(t, deleted[id])) deleted[id] = t;
    const cutoff = new Date(Date.now() - 400 * 864e5).toISOString();
    for (const [id, t] of Object.entries(deleted)) if (t < cutoff) delete deleted[id];

    const pick = (a, b) => {
      const map = new Map();
      for (const x of a || []) map.set(x.id, x);
      for (const x of b || []) {
        const cur = map.get(x.id);
        if (!cur || newer(x.updatedAt, cur.updatedAt)) map.set(x.id, x);
      }
      const order = (a || []).map(x => x.id).concat((b || []).map(x => x.id).filter(id => !(a || []).some(y => y.id === id)));
      return order.map(id => map.get(id)).filter(x => !(deleted[x.id] && !newer(x.updatedAt, deleted[x.id])));
    };
    out.notebooks = pick(local.notebooks, remote.notebooks);
    out.entries = pick(local.entries, remote.entries);
    out.daylogs = pick(local.daylogs, remote.daylogs);
    out.weekrecaps = pick(local.weekrecaps, remote.weekrecaps);
    out.calmlogs = pick(local.calmlogs, remote.calmlogs);
    out.deleted = deleted;
    out.yearLetters = Object.assign({}, remote.yearLetters || {}, local.yearLetters || {});
    const ls = local.settings || {}, rs = remote.settings || {};
    if (newer(rs.syncedAt, ls.syncedAt)) {
      for (const k of SYNC_SETTINGS) if (rs[k] !== undefined) out.settings[k] = rs[k];
      out.settings.syncedAt = rs.syncedAt;
    }
    // keep entries whose notebook vanished visible by moving them to the first notebook
    const ids = new Set(out.notebooks.map(n => n.id));
    if (out.notebooks.length) for (const e of out.entries) if (!ids.has(e.notebookId)) e.notebookId = out.notebooks[0].id;
    return out;
  }

  const enc = (s) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s) : Buffer.from(s, 'utf8'));
  const dec = (b) => (typeof TextDecoder !== 'undefined' ? new TextDecoder().decode(b) : Buffer.from(b).toString('utf8'));
  const isSealed = (b) => b && b.length > 33 && b[0] === 0x4a && b[1] === 0x45 && b[2] === 0x4e && b[3] === 0x43 && b[4] === 0x31; // "JENC1"

  /* env:
     drive: { folder(name, parentId?) -> id, list(folderId) -> [{id,name}], download(id) -> bytes, put(folderId, name, bytes, existing?) }
     getLock() -> lock object | null           writeLock(lock)
     currentKey() -> key | null                unwrap(secret, wrapped) -> key | null
     open(key, bytes) -> bytes (throws if wrong)
     rekey(newKey | null, lock)  re-encrypt everything on this device and save lock
     getState() -> journal object              setState(journal)  (saves, encrypted if a key is set)
     sealJournal(journal) -> bytes             listMedia() -> [names]
     readMediaRaw(name) -> bytes               writeMediaRaw(name, bytes)
     mediaNeedsReupload() -> bool              clearMediaReupload()
     progress(text) (optional) */
  async function syncNow(env, opts) {
    opts = opts || {};
    const say = env.progress || (() => {});
    say('Connecting to Google Drive…');
    const folder = await env.drive.folder('My Journal Sync');
    const mediaFolder = await env.drive.folder('media', folder);
    const files = await env.drive.list(folder);
    const fileOf = (n) => files.find(f => f.name === n);

    const remoteLock = fileOf('lock.json') ? JSON.parse(dec(await env.drive.download(fileOf('lock.json').id))) : null;
    const remoteJournal = fileOf('journal.json') ? await env.drive.download(fileOf('journal.json').id) : null;
    let localLock = await env.getLock();
    let key = env.currentKey();
    let rekeyed = false;

    // 1. make both devices use the same encryption key
    const localTurnedOff = localLock && !localLock.enabled && remoteLock && newer(localLock.updatedAt, remoteLock.updatedAt);
    if (remoteLock && remoteLock.enabled && !localTurnedOff) {
      let same = false;
      if (key && remoteJournal && isSealed(remoteJournal)) { try { await env.open(key, remoteJournal); same = true; } catch (_) { same = false; } }
      else if (key && localLock && localLock.pass && remoteLock.pass && localLock.rec && remoteLock.rec && localLock.rec.salt === remoteLock.rec.salt) same = true;
      if (!same) {
        if (!opts.password) return { needPassword: true, hint: remoteLock.hint || '' };
        const k = await env.unwrap(opts.password, remoteLock.pass);
        if (!k) return { needPassword: true, wrong: true, hint: remoteLock.hint || '' };
        say('Unlocking your synced journal…');
        await env.rekey(k, remoteLock);
        key = k; rekeyed = true;
      } else if (!localLock || newer(remoteLock.updatedAt, localLock.updatedAt)) {
        await env.writeLock(remoteLock); // e.g. password changed on the other device
      }
    } else if (remoteLock && !remoteLock.enabled && localLock && localLock.enabled && newer(remoteLock.updatedAt, localLock.updatedAt)) {
      say('Turning off encryption, like on your other device…');
      await env.rekey(null, remoteLock);
      key = null; rekeyed = true;
    }
    localLock = await env.getLock();

    // 2. merge entries
    say('Combining entries…');
    let remoteState = null;
    if (remoteJournal) {
      try { remoteState = JSON.parse(dec(isSealed(remoteJournal) ? await env.open(key, remoteJournal) : remoteJournal)); }
      catch (_) { remoteState = null; }
    }
    const before = await env.getState();
    const merged = remoteState ? merge(before, remoteState) : before;
    const changed = ['entries', 'notebooks', 'daylogs', 'weekrecaps', 'calmlogs', 'settings'].some(k => JSON.stringify(merged[k] || []) !== JSON.stringify(before[k] || []));
    if (changed) await env.setState(merged);

    // 3. send the combined journal back up
    say('Uploading…');
    await env.drive.put(folder, 'journal.json', await env.sealJournal(merged), fileOf('journal.json'));
    if (localLock) await env.drive.put(folder, 'lock.json', enc(JSON.stringify(localLock)), fileOf('lock.json'));

    // 4. photos and voice notes
    const remoteMedia = await env.drive.list(mediaFolder);
    const rByName = new Map(remoteMedia.map(f => [f.name, f]));
    const local = await env.listMedia();
    const lset = new Set(local);
    const reupload = rekeyed || (await env.mediaNeedsReupload());
    let up = 0, down = 0, i = 0;
    for (const n of local) {
      i++;
      if (!rByName.has(n) || reupload) { say(`Uploading photos (${i}/${local.length})…`); await env.drive.put(mediaFolder, n, await env.readMediaRaw(n), rByName.get(n)); up++; }
    }
    if (reupload) await env.clearMediaReupload();
    for (const f of remoteMedia) {
      if (!lset.has(f.name)) { say(`Downloading photos (${down + 1})…`); await env.writeMediaRaw(f.name, await env.drive.download(f.id)); down++; }
    }
    return { ok: true, changed: changed || down > 0 || rekeyed, state: changed ? merged : null, up, down, at: new Date().toISOString() };
  }

  return { merge, syncNow, SYNC_SETTINGS };
});
