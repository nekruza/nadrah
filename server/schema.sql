-- One row for each person who signed in with Apple. No name and no email.
create table if not exists accounts (
  apple_id text primary key,
  created_at timestamptz not null default now()
);
-- Apple's token for this person, encrypted. It is only used to end the link with Apple when the account is deleted.
alter table accounts add column if not exists apple_token text;

-- One row for each sign-in on a phone. Only the hash of the phone's secret is kept.
create table if not exists sessions (
  secret_hash text primary key,
  apple_id text not null references accounts on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists sessions_apple_id on sessions (apple_id);
