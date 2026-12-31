// Tests the real Neon database with a made-up person, and removes that person again.
import assert from 'node:assert/strict';
import { neon } from '@neondatabase/serverless';
import { addAccount, deleteAccount, deleteAccountMadeBefore } from '../server/accounts.js';

const sql = neon(process.env.DATABASE_URL);
const person = `test-${crypto.randomUUID()}`;
const count = async () => (await sql`select 1 from accounts where apple_id = ${person}`).length;

try {
  await addAccount(person);
  await addAccount(person);
  assert.equal(await count(), 1);
  await deleteAccountMadeBefore(person, new Date(Date.now() - 3600e3));
  assert.equal(await count(), 1);
} finally {
  await deleteAccount(person);
}
assert.equal(await count(), 0);
console.log('Neon works: made one account, kept it once, deleted it.');
