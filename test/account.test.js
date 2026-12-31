import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { createLocalJWKSet, exportJWK, exportPKCS8, generateKeyPair, importPKCS8, SignJWT } from 'jose';
import { wholeKey } from '../server/apple.js';
import { handlers } from '../server/handlers.js';

const db = new PGlite();
const sql = async (text, ...values) => (await db.query(text.reduce((a, b, i) => `${a}$${i}${b}`), values)).rows;
let ours, theirs, keys;

before(async () => {
  process.env.APPLE_PRIVATE_KEY = 'only for tests';
  ours = await generateKeyPair('RS256');
  theirs = await generateKeyPair('RS256');
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(ours.publicKey)), kid: 'k', alg: 'RS256' }] });
  await db.exec(readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8'));
});
beforeEach(() => db.exec('delete from accounts'));

const token = (claims = {}, { aud = 'app.nadrah.ios', iss = 'https://appleid.apple.com', key = ours, iat } = {}) =>
  new SignJWT({ sub: 'person-1', email: 'secret@example.com', ...claims }).setProtectedHeader({ alg: 'RS256', kid: 'k' })
    .setIssuer(iss).setAudience(aud).setIssuedAt(iat).setExpirationTime('1h').sign(key.privateKey);
const post = (body) => new Request('https://x.test', { method: 'POST', body: JSON.stringify(body) });
const del = (secret) => new Request('https://x.test', { method: 'DELETE', headers: secret ? { Authorization: `Bearer ${secret}` } : {} });
const rows = async (table) => (await db.query(`select * from ${table}`)).rows;
const make = (more) => handlers({ keys, sql, tokenFor: async (code) => `apple-token-${code}`, unlink: async () => {}, ...more });
const signIn = async (h, sub = 'person-1', authorizationCode = 'c') => {
  const r = await h.signIn(post({ identityToken: await token({ sub }), authorizationCode }));
  assert.equal(r.status, 200);
  return (await r.json()).session;
};

test('signing in on two phones makes one account, and no secret is saved readable', async () => {
  const h = make();
  const secrets = [await signIn(h), await signIn(h)];
  assert.notEqual(secrets[0], secrets[1]);
  const [accounts, sessions] = [await rows('accounts'), await rows('sessions')];
  assert.equal(accounts.length, 1);
  assert.equal(sessions.length, 2);
  assert.deepEqual(Object.keys(accounts[0]), ['apple_id', 'created_at', 'apple_token']);
  const saved = JSON.stringify([accounts, sessions]);
  for (const secret of [...secrets, 'apple-token-', 'secret@example.com']) assert.ok(!saved.includes(secret));
});

test('tokens that are not for Nadrah are refused', async () => {
  const old = Math.floor(Date.now() / 1000) - 3000;
  const bad = [await token({}, { aud: 'other.app' }), await token({}, { iss: 'https://evil.test' }), await token({}, { key: theirs }), await token({}, { iat: old }), 'nonsense'];
  for (const identityToken of bad) assert.equal((await make().signIn(post({ identityToken, authorizationCode: 'c' }))).status, 401);
  assert.equal((await make().signIn(post({ identityToken: await token() }))).status, 400);
  assert.equal((await rows('accounts')).length, 0);
});

test('no account is made if Apple refuses the code', async () => {
  const h = make({ tokenFor: async () => { throw new Error('invalid_grant'); } });
  assert.equal((await h.signIn(post({ identityToken: await token(), authorizationCode: 'c' }))).status, 503);
  assert.equal((await rows('accounts')).length, 0);
});

test('deleting needs only the secret, removes only that person, and unlinks the newest Apple token', async () => {
  const seen = [];
  const h = make({ unlink: async (t) => { seen.push(t); } });
  const first = await signIn(h, 'person-1', 'old');
  const second = await signIn(h, 'person-1', 'new');
  await signIn(h, 'person-2');
  assert.deepEqual(await (await h.remove(del(first))).json(), { ok: true, unlinked: true });
  assert.deepEqual(seen, ['apple-token-new']);
  assert.deepEqual((await rows('accounts')).map((a) => a.apple_id), ['person-2']);
  assert.deepEqual((await rows('sessions')).map((s) => s.apple_id), ['person-2']);
  assert.equal((await h.remove(del(second))).status, 401);
});

test('a wrong or missing secret deletes nothing', async () => {
  const h = make();
  await signIn(h);
  const { secret_hash } = (await rows('sessions'))[0];
  for (const secret of [undefined, 'wrong', secret_hash]) assert.equal((await h.remove(del(secret))).status, 401);
  assert.equal((await rows('accounts')).length, 1);
});

test('the account is deleted even if Apple does not answer, or it has no readable Apple token', async () => {
  const h = make({ unlink: async () => { throw new Error('down'); } });
  assert.deepEqual(await (await h.remove(del(await signIn(h)))).json(), { ok: true, unlinked: false });
  const secret = await signIn(make());
  await db.exec('update accounts set apple_token = null');
  assert.deepEqual(await (await make().remove(del(secret))).json(), { ok: true, unlinked: false });
  assert.equal((await rows('accounts')).length, 0);
});

test('a broken database gives 503, not success', async () => {
  const h = make({ sql: async () => { throw new Error('down'); } });
  assert.equal((await h.signIn(post({ identityToken: await token(), authorizationCode: 'c' }))).status, 503);
  assert.equal((await h.remove(del('x'))).status, 503);
});

test('the Apple key is read however it was pasted', async () => {
  const whole = await exportPKCS8((await generateKeyPair('ES256', { extractable: true })).privateKey);
  const middle = whole.trim().split('\n').slice(1, -1).join('\n');
  for (const text of [whole, middle, ` ${middle}\r\n`, whole.replaceAll('\n', '\\n'), whole.replaceAll('\n', ' ')]) {
    assert.ok(await importPKCS8(wholeKey(text), 'ES256'));
  }
});
