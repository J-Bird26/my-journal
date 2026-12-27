/* My Journal - talking to your Synology (code shared with Nest) (or any WebDAV server) for sync and backups.
   Shared by the Windows app (Node) and the phone app. Gives sync-core the same
   folder / list / download / put helpers as Google Drive, using file paths as ids. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.JournalDav = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // home network, Tailscale and plain names may use http; everything else must be https
  function isHomeAddress(host) {
    const h = String(host || '').toLowerCase();
    if (h === 'localhost' || /\.(local|ts\.net|lan|home\.arpa)$/.test(h) || !h.includes('.')) return true;
    const p = h.split('.').map(Number);
    if (p.length !== 4 || p.some(isNaN)) return false;
    return p[0] === 10 || p[0] === 127 || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127);
  }

  function checkAddress(url) {
    let u;
    try { u = new URL(url); } catch (_) { throw new Error('That address doesn\'t look right. It should look like http://192.168.1.20:5005 or https://yourname.synology.me:5006'); }
    if (u.protocol === 'http:' && !isHomeAddress(u.hostname)) throw new Error('For an address outside your home, use https (Synology\'s secure WebDAV port is usually 5006).');
    if (!/^https?:$/.test(u.protocol)) throw new Error('The address should start with http:// or https://');
    return u.origin;
  }

  const b64 = (s) => (typeof Buffer !== 'undefined' ? Buffer.from(s, 'utf8').toString('base64') : btoa(unescape(encodeURIComponent(s))));
  const encPath = (p) => p.split('/').map(seg => encodeURIComponent(seg)).join('/');
  const decodeXml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

  /* cfg: { url, user, pass, folder }  fetchFn: fetch-compatible function */
  function make(cfg, fetchFn) {
    const origin = checkAddress(cfg.url);
    const rootPath = '/' + String(cfg.folder || 'home/MyJournal').replace(/^\/+|\/+$/g, '');
    const auth = 'Basic ' + b64((cfg.user || '') + ':' + (cfg.pass || ''));

    async function req(method, path, opts) {
      opts = opts || {};
      let r;
      try {
        r = await fetchFn(origin + encPath(path), { method, headers: Object.assign({ Authorization: auth }, opts.headers || {}), body: opts.body });
      } catch (e) { throw new Error('Could not reach your Synology at ' + origin + '. Is it on, and are you at home or on Tailscale? (' + (e.message || e) + ')'); }
      if (r.status === 401) throw new Error('Your Synology did not accept the user name or password.');
      if (r.status === 403) throw new Error('Your Synology user is not allowed to use this folder (' + path + '). Check its permissions in DSM.');
      if (opts.ok && !opts.ok.includes(r.status)) throw new Error('Synology said ' + r.status + ' for ' + method + ' ' + path);
      return r;
    }
    const exists = async (path) => (await req('PROPFIND', path, { headers: { Depth: '0' }, ok: [207, 200, 404] })).status !== 404;
    async function ensureFolder(path) {
      if (await exists(path)) return path;
      const parts = path.split('/').filter(Boolean);
      let cur = '';
      for (const part of parts) {
        cur += '/' + part;
        if (!(await exists(cur))) {
          const r = await req('MKCOL', cur, { ok: [201, 405, 409, 403] });
          if (r.status === 409 || r.status === 403) throw new Error('Could not make the folder ' + cur + ' on your Synology. Check that the shared folder exists and your user can write to it.');
        }
      }
      return path;
    }
    async function list(folder) {
      const r = await req('PROPFIND', folder + '/', { headers: { Depth: '1', 'Content-Type': 'application/xml' }, ok: [207, 200],
        body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/><d:getlastmodified/></d:prop></d:propfind>' });
      const xml = await r.text();
      const out = [];
      const blocks = xml.split(/<(?:[a-zA-Z0-9]+:)?response[\s>]/i).slice(1);
      for (const b of blocks) {
        const href = (/<(?:[a-zA-Z0-9]+:)?href>([^<]*)</i.exec(b) || [])[1];
        if (!href) continue;
        let p = decodeURIComponent(decodeXml(href)).replace(/^https?:\/\/[^/]+/, '').replace(/\/+$/, '');
        if (p === folder.replace(/\/+$/, '')) continue;
        const isDir = /<(?:[a-zA-Z0-9]+:)?collection\s*\/?>/i.test(b);
        const size = Number((/<(?:[a-zA-Z0-9]+:)?getcontentlength>(\d+)</i.exec(b) || [])[1] || 0);
        const mod = (/<(?:[a-zA-Z0-9]+:)?getlastmodified>([^<]*)</i.exec(b) || [])[1];
        out.push({ id: p, name: p.split('/').pop(), size, isDir, modifiedTime: mod ? new Date(mod).toISOString() : '', createdTime: mod ? new Date(mod).toISOString() : '' });
      }
      return out.filter(f => !f.isDir);
    }
    async function download(id) {
      const r = await req('GET', id, { ok: [200] });
      return new Uint8Array(await r.arrayBuffer());
    }
    async function put(folder, name, bytes) {
      await req('PUT', folder + '/' + name, { body: bytes, headers: { 'Content-Type': 'application/octet-stream' }, ok: [200, 201, 204] });
      return folder + '/' + name;
    }
    const remove = (id) => req('DELETE', id, { ok: [200, 204, 404] });
    return {
      root: rootPath,
      // sync-core helpers
      folder: (name, parentId) => ensureFolder((parentId || rootPath) + '/' + name),
      list, download, put: (folderId, name, bytes) => put(folderId, name, bytes), remove,
      // a quick check that the address, login and folder work
      async test() { await ensureFolder(rootPath); const probe = rootPath + '/.journal-test'; await put(rootPath, '.journal-test', new Uint8Array([111, 107])); await remove(probe); return true; }
    };
  }

  return { make, isHomeAddress, checkAddress };
});
