create table if not exists bot_users (
  id bigserial primary key,
  telegram_id text unique,
  username text,
  first_name text,
  language text not null default 'en',
  language_locked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists checks (
  id bigserial primary key,
  user_id bigint references bot_users(id),
  telegram_id text,
  source text not null default 'web',
  query text not null,
  kind text not null default 'news',
  language text not null default 'en',
  status text not null default 'watching',
  true_pct integer not null default 0,
  false_pct integer not null default 0,
  result_count integer not null default 0,
  ai_pct integer not null default 0,
  summary text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  next_check_at timestamptz not null default now(),
  settled_at timestamptz,
  recheck_count integer not null default 0
);

create table if not exists check_runs (
  id bigserial primary key,
  check_id bigint not null references checks(id),
  ran_at timestamptz not null default now(),
  true_pct integer not null default 0,
  false_pct integer not null default 0,
  result_count integer not null default 0,
  ai_pct integer not null default 0,
  summary text
);

create table if not exists check_sources (
  id bigserial primary key,
  run_id bigint not null references check_runs(id),
  url text not null,
  title text,
  outlet text,
  verdict text not null,
  snippet text
);

create index if not exists checks_next_check_idx on checks (status, next_check_at);
create index if not exists checks_telegram_idx on checks (telegram_id, created_at desc);
create index if not exists check_runs_check_idx on check_runs (check_id, ran_at desc);
