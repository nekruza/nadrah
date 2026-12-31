import { neon } from '@neondatabase/serverless';

const connect = () => neon(process.env.DATABASE_URL);

export async function addAccount(person, sql = connect()) {
  await sql`insert into accounts (apple_id) values (${person}) on conflict do nothing`;
}

export async function deleteAccount(person, sql = connect()) {
  await sql`delete from accounts where apple_id = ${person}`;
}

/** A late message from Apple must not delete an account that the person made again after it. */
export async function deleteAccountMadeBefore(person, time, sql = connect()) {
  await sql`delete from accounts where apple_id = ${person} and created_at <= ${time.toISOString()}`;
}
