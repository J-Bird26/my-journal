// Encryption for the journal. A random "data key" encrypts journal.json and every photo
// and voice note (AES-256-GCM). The data key itself is stored only in wrapped form:
// once wrapped with the user's password, once with a recovery key shown to the user.
const crypto = require('crypto');

const MAGIC = Buffer.from('JENC1');

function kdf(secret, saltHex) {
  return crypto.scryptSync(String(secret).normalize('NFKC'), Buffer.from(saltHex, 'hex'), 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}

function seal(key, plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), body]);
}

function isSealed(buf) { return buf.length > 33 && buf.subarray(0, 5).equals(MAGIC); }

function open(key, buf) {
  if (!isSealed(buf)) throw new Error('not encrypted');
  const iv = buf.subarray(5, 17), tag = buf.subarray(17, 33), body = buf.subarray(33);
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]);
}

function wrap(secret, dataKey) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, box: seal(kdf(secret, salt), dataKey).toString('base64') };
}

function unwrap(secret, w) {
  try { return open(kdf(secret, w.salt), Buffer.from(w.box, 'base64')); } catch (_) { return null; }
}

function newRecoveryKey() {
  // e.g. 7K2M-9QXD-... easy to write down (no 0/O/1/I)
  const abc = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = crypto.randomBytes(20);
  let s = '';
  for (let i = 0; i < 20; i++) { s += abc[bytes[i] % abc.length]; if (i % 4 === 3 && i < 19) s += '-'; }
  return s;
}

const normRecovery = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/(.{4})(?=.)/g, '$1-');

module.exports = { seal, open, isSealed, wrap, unwrap, newRecoveryKey, normRecovery, randomKey: () => crypto.randomBytes(32) };
