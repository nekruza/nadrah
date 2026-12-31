-- One row for each person who signed in with Apple. No name and no email.
create table if not exists accounts (
  apple_id text primary key,
  created_at timestamptz not null default now()
);
