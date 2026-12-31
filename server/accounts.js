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

/** Replaces the whole profile. Without a goal, any goal saved before is removed. */
export async function saveProfile(person, { goal = null, ...data }, sql = connect()) {
  await sql`insert into profiles (apple_id, data, goal, goal_consent_at)
    values (${person}, ${JSON.stringify(data)}::jsonb, ${goal}::text, case when ${goal}::text is not null then now() end)
    on conflict (apple_id) do update set data = excluded.data, goal = excluded.goal, saved_at = now(),
      goal_consent_at = case when excluded.goal is not null then coalesce(profiles.goal_consent_at, now()) end`;
}

export async function readProfile(person, sql = connect()) {
  const [profile] = await sql`select data, goal, saved_at from profiles where apple_id = ${person}`;
  const tips = await sql`select product_id, purchased_at from tips where apple_id = ${person} order by purchased_at`;
  return {
    profile: profile ? { ...profile.data, ...(profile.goal && { goal: profile.goal }), savedAt: new Date(profile.saved_at).getTime() } : null,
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
