import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { handlers } from '../server/handlers.js';

const db = new PGlite();
const sql = async (text, ...values) => (await db.query(text.reduce((a, b, i) => `${a}$${i}${b}`), values)).rows;
let ours, theirs, keys;

before(async () => {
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
const people = async () => (await db.query('select * from accounts')).rows;
const make = (more) => handlers({ keys, sql, unlink: async () => {}, ...more });

test('signing in twice makes one account, without email', async () => {
  for (let i = 0; i < 2; i++) assert.equal((await make().signIn(post({ identityToken: await token() }))).status, 200);
  const rows = await people();
  assert.equal(rows.length, 1);
  assert.deepEqual(Object.keys(rows[0]), ['apple_id', 'created_at']);
});

test('tokens that are not for Nadrah are refused', async () => {
  const old = Math.floor(Date.now() / 1000) - 3000;
  const bad = [await token({}, { aud: 'other.app' }), await token({}, { iss: 'https://evil.test' }), await token({}, { key: theirs }), await token({}, { iat: old }), 'nonsense'];
  for (const identityToken of bad) {
    assert.equal((await make().signIn(post({ identityToken }))).status, 401);
    assert.equal((await make().remove(post({ identityToken, authorizationCode: 'c' }))).status, 401);
  }
  assert.equal((await make().signIn(post({}))).status, 400);
  assert.equal((await people()).length, 0);
});

test('deleting removes only that person and unlinks Apple', async () => {
  const seen = [];
  const h = make({ unlink: async (...a) => { seen.push(a); } });
  await h.signIn(post({ identityToken: await token() }));
  await h.signIn(post({ identityToken: await token({ sub: 'person-2' }) }));
  const r = await h.remove(post({ identityToken: await token(), authorizationCode: 'code' }));
  assert.deepEqual(await r.json(), { ok: true, unlinked: true });
  assert.deepEqual(seen, [['code', 'person-1']]);
  assert.deepEqual((await people()).map((p) => p.apple_id), ['person-2']);
});

test('the account is deleted even if Apple does not answer', async () => {
  const h = make({ unlink: async () => { throw new Error('down'); } });
  await h.signIn(post({ identityToken: await token() }));
  const r = await h.remove(post({ identityToken: await token(), authorizationCode: 'code' }));
  assert.deepEqual(await r.json(), { ok: true, unlinked: false });
  assert.equal((await people()).length, 0);
});

test('a broken database gives 503, not success', async () => {
  const h = make({ sql: async () => { throw new Error('down'); } });
  assert.equal((await h.signIn(post({ identityToken: await token() }))).status, 503);
  assert.equal((await h.remove(post({ identityToken: await token(), authorizationCode: 'c' }))).status, 503);
});

test("Apple's message deletes the account, but not one made later", async () => {
  const send = async (type, event_time) =>
    (await make().notice(post({ payload: await token({ events: JSON.stringify({ type, sub: 'person-1', event_time }) }) }))).status;
  await make().signIn(post({ identityToken: await token() }));
  assert.equal(await send('email-disabled', Date.now() + 1000), 200);
  assert.equal(await send('consent-revoked', Date.now() - 60000), 200);
  assert.equal((await people()).length, 1);
  assert.equal(await send('account-delete', Math.floor(Date.now() / 1000) - 60), 200);
  assert.equal((await people()).length, 1);
  assert.equal(await send('consent-revoked', Date.now() + 1000), 200);
  assert.equal((await people()).length, 0);
});
