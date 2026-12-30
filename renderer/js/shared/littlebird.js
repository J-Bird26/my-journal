/* My Journal - connecting to Littlebird (your work memory) through its official MCP server.
   Write only: My Journal saves entries into Littlebird and never reads or searches your Littlebird memory
   Nothing from Littlebird is sent to Claude, ChatGPT or Gemini.
   Shared by the Windows app (Node fetch) and the phone app (bridge fetch). Sign-in is standard MCP OAuth:
   discovery, dynamic client registration and PKCE, with a loopback redirect on 127.0.0.1. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LittlebirdCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MCP_URL = 'https://mcp.littlebird.ai/mcp';
  const PROTOCOL = '2025-06-18';

  async function getJSON(fetchFn, url) {
    const r = await fetchFn(url, { headers: { Accept: 'application/json' } });
    if (!r.ok) return null;
    try { return await r.json(); } catch (_) { return null; }
  }

  // ---------- sign-in ----------
  async function discover(fetchFn) {
    const origin = new URL(MCP_URL).origin;
    const prm = (await getJSON(fetchFn, origin + '/.well-known/oauth-protected-resource/mcp')) || (await getJSON(fetchFn, origin + '/.well-known/oauth-protected-resource')) || {};
    const issuer = (prm.authorization_servers && prm.authorization_servers[0]) || origin;
    const iu = new URL(issuer);
    const path = iu.pathname.replace(/\/+$/, '');
    const meta = (await getJSON(fetchFn, iu.origin + '/.well-known/oauth-authorization-server' + path)) ||
      (await getJSON(fetchFn, iu.origin + '/.well-known/openid-configuration' + path)) ||
      (path ? await getJSON(fetchFn, iu.origin + path + '/.well-known/openid-configuration') : null);
    if (!meta || !meta.authorization_endpoint || !meta.token_endpoint) throw new Error('Could not find Littlebird\'s sign-in page. Please try again later.');
    meta.scopes = (prm.scopes_supported || meta.scopes_supported || []).join(' ');
    return meta;
  }

  async function register(fetchFn, meta, redirect) {
    if (!meta.registration_endpoint) throw new Error('Littlebird did not allow My Journal to register. Please try again later.');
    const r = await fetchFn(meta.registration_endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ client_name: 'My Journal', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.client_id) throw new Error('Littlebird did not allow My Journal to register (' + (j.error_description || j.error || r.status) + ').');
    return { client_id: j.client_id, client_secret: j.client_secret || '' };
  }

  function authUrl(meta, client, redirect, challenge, state) {
    const p = new URLSearchParams({ response_type: 'code', client_id: client.client_id, redirect_uri: redirect, code_challenge: challenge, code_challenge_method: 'S256', state, resource: MCP_URL });
    if (meta.scopes) p.set('scope', meta.scopes);
    return meta.authorization_endpoint + (meta.authorization_endpoint.includes('?') ? '&' : '?') + p.toString();
  }

  async function tokenRequest(fetchFn, meta, client, params) {
    const body = new URLSearchParams(Object.assign({ client_id: client.client_id, resource: MCP_URL }, params));
    if (client.client_secret) body.set('client_secret', client.client_secret);
    const r = await fetchFn(meta.token_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: body.toString() });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new Error((params.grant_type === 'refresh_token' ? 'Your Littlebird sign-in ran out. Please sign in to Littlebird again in Settings > AI.' : 'Could not finish signing in to Littlebird') + ' (' + (j.error_description || j.error || r.status) + ')');
    return j;
  }

  // the whole saved sign-in: endpoints, client and tokens
  function authFrom(meta, client, tok, prev) {
    return {
      token_endpoint: meta.token_endpoint, client_id: client.client_id, client_secret: client.client_secret || '',
      access_token: tok.access_token, refresh_token: tok.refresh_token || (prev && prev.refresh_token) || '',
      expires_at: Date.now() + ((Number(tok.expires_in) || 3600) - 60) * 1000
    };
  }
  async function exchange(fetchFn, meta, client, code, verifier, redirect) {
    return authFrom(meta, client, await tokenRequest(fetchFn, meta, client, { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect }));
  }
  async function refresh(fetchFn, auth) {
    if (!auth.refresh_token) throw new Error('Your Littlebird sign-in ran out. Please sign in to Littlebird again in Settings > AI.');
    const tok = await tokenRequest(fetchFn, { token_endpoint: auth.token_endpoint }, auth, { grant_type: 'refresh_token', refresh_token: auth.refresh_token });
    return authFrom({ token_endpoint: auth.token_endpoint }, auth, tok, auth);
  }

  // ---------- talking to the MCP server ----------
  function parseBody(text, id) {
    const t = String(text || '').trim();
    if (!t) return null;
    if (t[0] === '{' || t[0] === '[') { const j = JSON.parse(t); return Array.isArray(j) ? j.find(m => m.id === id) : j; }
    // server-sent events: "data: {...}" lines
    let found = null, buf = [];
    const flush = () => { if (!buf.length) return; try { const m = JSON.parse(buf.join('\n')); if (m.id === id) found = m; } catch (_) {} buf = []; };
    for (const line of t.split(/\r?\n/)) { if (line.startsWith('data:')) buf.push(line.slice(5).trim()); else if (!line.trim()) flush(); }
    flush();
    return found;
  }

  /* store: { get(), set(auth) } keeps the sign-in. */
  function client(fetchFn, store, appVersion) {
    let session = null, nextId = 1, tools = null;
    async function token(force) {
      let a = await store.get();
      if (!a) throw new Error('Sign in to Littlebird first (Settings > AI).');
      if (force || !a.access_token || Date.now() > a.expires_at) { a = await refresh(fetchFn, a); await store.set(a); }
      return a.access_token;
    }
    async function post(msg, retried) {
      const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer ' + await token(retried) };
      if (session) headers['Mcp-Session-Id'] = session;
      if (msg.method !== 'initialize') headers['MCP-Protocol-Version'] = PROTOCOL;
      let r;
      try { r = await fetchFn(MCP_URL, { method: 'POST', headers, body: JSON.stringify(msg) }); }
      catch (_) { throw new Error('Could not reach Littlebird. Check your internet connection.'); }
      if (r.status === 401 && !retried) return post(msg, true);
      if (r.status === 404 && session && !retried) { session = null; await init(); return post(msg, true); }
      if (r.status === 403) throw new Error('Littlebird said no. The Littlebird connection needs a Plus, Power or Pro plan.');
      if (!r.ok && r.status !== 202) throw new Error('Littlebird error ' + r.status);
      const sid = r.headers.get('mcp-session-id'); if (sid) session = sid;
      if (msg.id === undefined) return null;
      const m = parseBody(await r.text(), msg.id);
      if (!m) throw new Error('Littlebird sent back an empty answer.');
      if (m.error) throw new Error('Littlebird: ' + (m.error.message || 'error'));
      return m.result;
    }
    async function init() {
      await post({ jsonrpc: '2.0', id: nextId++, method: 'initialize', params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'My Journal', version: appVersion || '1' } } });
      await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    }
    async function ready() { if (!session) await init(); }
    async function listTools() {
      if (tools) return tools;
      await ready();
      const r = await post({ jsonrpc: '2.0', id: nextId++, method: 'tools/list', params: {} });
      tools = (r && r.tools) || [];
      return tools;
    }
    async function call(name, args) {
      await ready();
      const r = await post({ jsonrpc: '2.0', id: nextId++, method: 'tools/call', params: { name, arguments: args } });
      const text = ((r && r.content) || []).filter(c => c.type === 'text').map(c => c.text).join('\n').trim();
      if (r && r.isError) throw new Error('Littlebird: ' + (text || 'the request did not work'));
      return text;
    }
    // pick the right tools by name, since Littlebird shows its list only after sign-in
    const textProps = (t) => Object.entries((t.inputSchema && t.inputSchema.properties) || {}).filter(([, v]) => !v.type || v.type === 'string').map(([k]) => k);
    function pick(list, want, avoid) {
      return list.find(t => want.test(t.name) && /context|memor|note/i.test(t.name) && !avoid.test(t.name)) ||
        list.find(t => want.test(t.name) && !avoid.test(t.name) && /context|memor|note/i.test(t.description || '')) ||
        list.find(t => want.test(t.name) && !avoid.test(t.name));
    }
    function argName(t, preferred) {
      const props = textProps(t), req = (t.inputSchema && t.inputSchema.required) || [];
      return props.find(p => preferred.test(p)) || req.find(p => props.includes(p)) || props[0];
    }
    async function addTool() { return pick(await listTools(), /add|save|create|write|remember/i, /routine|meeting|chat/i); }
    return {
      listTools,
      async add(title, text) {
        const t = await addTool();
        if (!t) throw new Error('Littlebird has no way for My Journal to add notes.');
        const props = textProps(t);
        const args = {};
        const titleKey = props.find(p => /^(title|name|subject)$/i.test(p));
        const bodyKey = argName(t, /^(content|text|body|note|context|value|data)$/i);
        if (titleKey && titleKey !== bodyKey) { args[titleKey] = title; args[bodyKey] = text; } else args[bodyKey] = (title ? title + '\n\n' : '') + text;
        return call(t.name, args);
      },
      async toolNames() { return (await listTools()).map(t => t.name); }
    };
  }

  return { MCP_URL, discover, register, authUrl, exchange, refresh, client, parseBody };
});
