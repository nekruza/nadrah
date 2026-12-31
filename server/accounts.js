import { neon } from '@neondatabase/serverless';

const connect = () => neon(process.env.DATABASE_URL);

export async function signIn(person, appleToken, secretHash, sql = connect()) {
  await sql`with account as (
      insert into accounts (apple_id, apple_token) values (${person}, ${appleToken})
      on conflict (apple_id) do update set apple_token = excluded.apple_token returning apple_id)
    insert into sessions (secret_hash, apple_id) select ${secretHash}, apple_id from account`;
}

/** Deletes the account and all its sign-ins. Returns the deleted row, or undefined if the secret is not known. */
export async function deleteAccount(secretHash, sql = connect()) {
  const rows = await sql`delete from accounts where apple_id = (select apple_id from sessions where secret_hash = ${secretHash}) returning apple_token`;
  return rows[0];
}
