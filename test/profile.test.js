import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createPrivateKey, X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { SignJWT } from 'jose';
import { deleteAccount, signIn } from '../server/accounts.js';
import { handlers } from '../server/handlers.js';
import { hash } from '../server/secrets.js';
import { readTip } from '../server/tips.js';

const db = new PGlite();
const sql = async (text, ...values) => (await db.query(text.reduce((a, b, i) => `${a}$${i}${b}`), values)).rows;
const tip = { transactionId: '1', productId: 'app.nadrah.ios.tip.small', purchaseDate: 1798700000000, environment: 'Sandbox' };
const h = handlers({ sql, readTip: async (text) => (text === 'good' ? tip : null) });

const call = async (work, secret, body) => {
  const headers = secret ? { Authorization: `Bearer ${secret}` } : {};
  const r = await work(new Request('https://x.test', { method: body === undefined ? 'GET' : 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }));
  return [r.status, await r.json()];
};
const profile = { openMinutes: 20, lockMinutes: 60, verseOn: true };
const read = async (secret = 'a') => { const p = (await call(h.readProfile, secret))[1].profile; delete p?.savedAt; return p; };

before(() => db.exec(readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8')));
beforeEach(async () => {
  await db.exec('delete from accounts');
  await signIn('person-1', 't', hash('a'), sql);
  await signIn('person-2', 't', hash('b'), sql);
});

test('a profile comes back as it was saved, only to its own person', async () => {
  assert.deepEqual(await call(h.readProfile, 'a'), [200, { profile: null, tips: [] }]);
  assert.deepEqual(await call(h.saveProfile, 'a', profile), [200, { ok: true }]);
  assert.deepEqual(await read(), profile);
  assert.equal(await read('b'), null);
});

test('the goal needs a yes, and goes away when it is left out', async () => {
  assert.equal((await call(h.saveProfile, 'a', { ...profile, goal: 'quran' }))[0], 400);
  assert.equal((await call(h.saveProfile, 'a', { ...profile, goal: 'quran', goalConsent: true }))[0], 200);
  assert.deepEqual(await read(), { ...profile, goal: 'quran' });
  const first = (await db.query('select goal_consent_at from profiles')).rows[0].goal_consent_at;
  await call(h.saveProfile, 'a', { ...profile, goal: 'family', goalConsent: true });
  assert.deepEqual((await db.query('select goal_consent_at from profiles')).rows[0].goal_consent_at, first);
  await call(h.saveProfile, 'a', profile);
  assert.deepEqual((await db.query('select goal, goal_consent_at from profiles')).rows, [{ goal: null, goal_consent_at: null }]);
});

test('usage numbers and app codes are never saved', async () => {
  await call(h.saveProfile, 'a', { ...profile, apps: 'a.secret', days: [{ day: 'secret' }] });
  assert.ok(!JSON.stringify((await db.query('select * from profiles')).rows).includes('secret'));
});

test('wrong values are refused', async () => {
  const bad = [null, [], 'not json', { ...profile, openMinutes: 5 }, { ...profile, lockMinutes: '60' }, { ...profile, verseOn: 1 },
    { ...profile, goal: 'other', goalConsent: true }, { ...profile, extra: 'x'.repeat(30000) }];
  for (const body of bad) assert.equal((await call(h.saveProfile, 'a', body))[0], 400, JSON.stringify(body)?.slice(0, 80));
});

test('nothing works without signing in', async () => {
  for (const secret of [undefined, 'wrong', hash('a')]) {
    assert.equal((await call(h.readProfile, secret))[0], 401);
    assert.equal((await call(h.saveProfile, secret, profile))[0], 401);
    assert.equal((await call(h.addTip, secret, { signedTransaction: 'good' }))[0], 401);
  }
});

test('a tip is saved once and belongs to the first account', async () => {
  for (let i = 0; i < 2; i++) assert.equal((await call(h.addTip, 'a', { signedTransaction: 'good' }))[0], 200);
  assert.equal((await call(h.addTip, 'b', { signedTransaction: 'good' }))[0], 409);
  assert.equal((await call(h.addTip, 'a', { signedTransaction: 'bad' }))[0], 400);
  assert.deepEqual((await call(h.readProfile, 'a'))[1].tips, [{ productId: tip.productId, purchasedAt: tip.purchaseDate }]);
});

test('deleting the account deletes the profile and the tips', async () => {
  await call(h.saveProfile, 'a', { ...profile, goal: 'quran', goalConsent: true });
  await call(h.addTip, 'a', { signedTransaction: 'good' });
  await call(h.saveProfile, 'b', profile);
  await deleteAccount(hash('a'), sql);
  for (const table of ['accounts', 'sessions', 'profiles']) {
    assert.deepEqual((await db.query(`select apple_id from ${table}`)).rows, [{ apple_id: 'person-2' }], table);
  }
  assert.equal((await db.query('select 1 from tips')).rows.length, 0);
});

test("only tips with a certificate chain from Apple's root are accepted", async () => {
  // Makes the same kind of chain as Apple's: root, middle and leaf, with Apple's two markers.
  const dir = mkdtempSync(join(tmpdir(), 'chain-'));
  const ssl = (...args) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' });
  writeFileSync(join(dir, 'e.cnf'), `[middle]\nbasicConstraints=critical,CA:TRUE\n1.2.840.113635.100.6.2.1=ASN1:NULL\n[leaf]\nbasicConstraints=CA:FALSE\n1.2.840.113635.100.6.11.1=ASN1:NULL\n`);
  for (const name of ['root', 'middle', 'leaf']) ssl('genpkey', '-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:P-256', '-out', `${name}.key`);
  ssl('req', '-x509', '-new', '-key', 'root.key', '-subj', '/CN=root', '-days', '30', '-out', 'root.pem');
  for (const [name, by] of [['middle', 'root'], ['leaf', 'middle']]) {
    ssl('req', '-new', '-key', `${name}.key`, '-subj', `/CN=${name}`, '-out', `${name}.csr`);
    ssl('x509', '-req', '-in', `${name}.csr`, '-CA', `${by}.pem`, '-CAkey', `${by}.key`, '-CAcreateserial', '-days', '30', '-extfile', 'e.cnf', '-extensions', name, '-out', `${name}.pem`);
  }
  const der = (name) => new X509Certificate(readFileSync(join(dir, `${name}.pem`))).raw;
  const x5c = ['leaf', 'middle', 'root'].map((name) => der(name).toString('base64'));
  const key = createPrivateKey(readFileSync(join(dir, 'leaf.key')));
  const sign = (claims) => new SignJWT({ ...tip, bundleId: 'app.nadrah.ios', type: 'Consumable', signedDate: Date.now(), ...claims })
    .setProtectedHeader({ alg: 'ES256', x5c }).sign(key);

  const good = await sign();
  assert.equal((await readTip(good, der('root'))).transactionId, '1');
  assert.equal((await readTip(await sign({ environment: 'Production' }), der('root'))).environment, 'Production');
  assert.equal(await readTip(good), null, "not signed under Apple's real root");
  for (const wrong of [{ bundleId: 'other.app' }, { productId: 'other' }, { type: 'Auto-Renewable Subscription' }, { environment: 'Xcode' }, { revocationDate: Date.now() }]) {
    assert.equal(await readTip(await sign(wrong), der('root')), null, JSON.stringify(wrong));
  }
  assert.equal(await readTip(`${good.slice(0, -6)}AAAAAA`, der('root')), null);
  assert.equal(await readTip('nonsense', der('root')), null);
});
