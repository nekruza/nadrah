// Tests the real Neon database with a made-up person, and removes that person again.
import assert from 'node:assert/strict';
import { neon } from '@neondatabase/serverless';
import { deleteAccount, signIn } from '../server/accounts.js';

const sql = neon(process.env.DATABASE_URL);
const person = `test-${crypto.randomUUID()}`;
const count = async () => (await sql`select 1 from sessions where apple_id = ${person}`).length;

try {
  await signIn(person, 'first', `${person}-a`);
  await signIn(person, 'second', `${person}-b`);
  assert.equal(await count(), 2);
  assert.deepEqual(await deleteAccount(`${person}-a`), { apple_token: 'second' });
  assert.equal(await count(), 0);
  assert.equal(await deleteAccount(`${person}-b`), undefined);
} finally {
  await sql`delete from accounts where apple_id = ${person}`;
}
console.log('Neon works: made one account with two sign-ins, and deleted all of it.');
