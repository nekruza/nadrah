import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { deleteAccount, signIn } from '../server/accounts.js';
import { handlers } from '../server/handlers.js';
import { hash } from '../server/secrets.js';

const db = new PGlite();
const sql = async (text, ...values) => (await db.query(text.reduce((a, b, i) => `${a}$${i}${b}`), values)).rows;
const h = handlers({ sql });
const good = (more) => ({ id: crypto.randomUUID(), text: 'I like it', appVersion: '1.0 (27)', iosVersion: '26.2', ...more });
const send = async (body, secret = 'a') => (await h.addFeedback(new Request('https://x.test', {
  method: 'POST', headers: secret ? { Authorization: `Bearer ${secret}` } : {}, body: JSON.stringify(body) }))).status;
const saved = async () => (await db.query('select apple_id, message from feedback order by created_at')).rows;

before(() => db.exec(readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8')));
beforeEach(async () => {
  await db.exec('delete from accounts');
  await signIn('person-1', 't', hash('a'), sql);
  await signIn('person-2', 't', hash('b'), sql);
});

test('a message is saved once, with nothing extra', async () => {
  const body = good({ text: '  السلام عليكم 🌙\nThank you\0 \ud83d', apps: 'secret' });
  assert.equal(await send(body), 200);
  assert.equal(await send(body), 200);
  assert.deepEqual(await saved(), [{ apple_id: 'person-1', message: 'السلام عليكم 🌙\nThank you \ufffd' }]);
  assert.ok(!JSON.stringify((await db.query('select * from feedback')).rows).includes('secret'));
});

test('two people can use the same id without a problem', async () => {
  const body = good();
  assert.equal(await send(body), 200);
  assert.equal(await send({ ...body, text: 'Other' }, 'b'), 200);
  assert.equal((await saved()).length, 2);
});

test('wrong messages are refused', async () => {
  for (const body of [null, {}, good({ id: 'x' }), good({ text: ' \n\0' }), good({ text: 5 }), good({ text: 'a'.repeat(2001) }),
    good({ text: 'a'.repeat(30000) }), good({ id: undefined })]) assert.equal(await send(body), 400);
  assert.equal(await send(good(), null), 401);
  assert.equal(await send(good(), 'wrong'), 401);
  assert.deepEqual(await saved(), []);
});

test('the versions are saved, and may be missing or strange', async () => {
  const versions = async () => (await db.query('select app_version, ios_version from feedback')).rows[0];
  assert.equal(await send(good({ text: 'ß'.repeat(2000) })), 200);
  assert.deepEqual(await versions(), { app_version: '1.0 (27)', ios_version: '26.2' });
  for (const other of [undefined, null, 5000000, '<b>', {}]) {
    await db.exec('delete from feedback');
    assert.equal(await send(good({ appVersion: undefined, iosVersion: typeof other === 'number' ? '<b>' : other })), 200);
    assert.deepEqual(await versions(), { app_version: null, ios_version: null });
  }
});

test('one person can send 10 messages in 24 hours', async () => {
  const first = good();
  assert.equal(await send(first), 200);
  for (let i = 0; i < 9; i++) assert.equal(await send(good()), 200);
  assert.equal(await send(good()), 429);
  assert.equal(await send(first), 200, 'a repeat of a saved message is still fine');
  assert.equal(await send(good(), 'b'), 200);
  await db.exec("update feedback set created_at = now() - interval '25 hours'");
  assert.equal(await send(good()), 200);
});

test('deleting the account deletes its messages', async () => {
  await send(good());
  await send(good(), 'b');
  await deleteAccount(hash('a'), sql);
  assert.deepEqual((await saved()).map((row) => row.apple_id), ['person-2']);
});
