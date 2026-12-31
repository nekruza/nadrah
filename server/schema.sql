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

-- A copy of what the phone keeps: the settings. Never usage numbers or which apps are blocked.
-- The goal is only here if the person said yes to saving it; goal_consent_at is when they did.
create table if not exists profiles (
  apple_id text primary key references accounts on delete cascade,
  data jsonb not null,
  goal text,
  goal_consent_at timestamptz,
  saved_at timestamptz not null default now(),
  check ((goal is null) = (goal_consent_at is null))
);

-- One row for each tip that Apple's signature proves.
create table if not exists tips (
  transaction_id text primary key,
  apple_id text not null references accounts on delete cascade,
  product_id text not null,
  purchased_at timestamptz not null,
  environment text not null
);
create index if not exists tips_apple_id on tips (apple_id);
