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

-- A copy of what the phone keeps: the settings. Never the goal, usage numbers or which apps are blocked.
create table if not exists profiles (
  apple_id text primary key references accounts on delete cascade,
  data jsonb not null,
  saved_at timestamptz not null default now()
);
-- The goal was saved here for a few hours. Now it stays on the phone.
alter table profiles drop column if exists goal, drop column if exists goal_consent_at;

-- One row for each tip that Apple's signature proves.
create table if not exists tips (
  transaction_id text primary key,
  apple_id text not null references accounts on delete cascade,
  product_id text not null,
  purchased_at timestamptz not null,
  environment text not null
);
create index if not exists tips_apple_id on tips (apple_id);

-- One row for each message that someone sends from the app. The phone makes the id, so a repeated send is saved once.
create table if not exists feedback (
  created_at timestamptz not null default now(),
  message text not null,
  app_version text,
  ios_version text,
  apple_id text not null references accounts on delete cascade,
  id uuid not null,
  primary key (apple_id, id)
);
