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

export async function personWith(secretHash, sql = connect()) {
  const rows = await sql`select apple_id from sessions where secret_hash = ${secretHash}`;
  return rows[0]?.apple_id;
}

/** Replaces the whole profile. */
export async function saveProfile(person, data, sql = connect()) {
  await sql`insert into profiles (apple_id, data) values (${person}, ${JSON.stringify(data)}::jsonb)
    on conflict (apple_id) do update set data = excluded.data, saved_at = now()`;
}

export async function readProfile(person, sql = connect()) {
  const [profile] = await sql`select data, saved_at from profiles where apple_id = ${person}`;
  const tips = await sql`select product_id, purchased_at from tips where apple_id = ${person} order by purchased_at`;
  return {
    profile: profile ? { ...profile.data, savedAt: new Date(profile.saved_at).getTime() } : null,
    tips: tips.map((tip) => ({ productId: tip.product_id, purchasedAt: new Date(tip.purchased_at).getTime() })),
  };
}

/** Returns false if another account has this tip already. */
export async function saveTip(person, tip, sql = connect()) {
  await sql`insert into tips (transaction_id, apple_id, product_id, purchased_at, environment)
    values (${tip.transactionId}, ${person}, ${tip.productId}, ${new Date(tip.purchaseDate).toISOString()}, ${tip.environment})
    on conflict do nothing`;
  const rows = await sql`select 1 from tips where transaction_id = ${tip.transactionId} and apple_id = ${person}`;
  return rows.length === 1;
}

/** Saves a message once, however often the phone sends it. Returns false if this person sent 10 others in the last 24 hours. */
export async function saveFeedback(person, { id, message, appVersion, iosVersion }, sql = connect()) {
  await sql`insert into feedback (apple_id, id, message, app_version, ios_version)
    select ${person}::text, ${id}::uuid, ${message}::text, ${appVersion}::text, ${iosVersion}::text
    where (select count(*) from feedback where apple_id = ${person} and created_at > now() - interval '24 hours') < 10
    on conflict do nothing`;
  const rows = await sql`select 1 from feedback where apple_id = ${person} and id = ${id}::uuid`;
  return rows.length === 1;
}
