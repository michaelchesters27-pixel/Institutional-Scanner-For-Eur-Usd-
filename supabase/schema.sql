create table if not exists scanner_state (
  id integer primary key,
  current_state text not null default 'NO_TRADE',
  title text,
  message text,
  bias text,
  pdh numeric,
  pdl numeric,
  asia_high numeric,
  asia_low numeric,
  next_scan_at timestamptz,
  last_scan_at timestamptz,
  last_signal_fingerprint text,
  latest_trade_id bigint,
  checklist jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

insert into scanner_state (id, current_state, title, message)
values (1, 'NO_TRADE', 'Scanner ready', 'Waiting for first scheduled scan')
on conflict (id) do nothing;

create table if not exists trade_ideas (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  signal_time timestamptz,
  signal_state text not null,
  symbol text not null default 'EUR/USD',
  direction text,
  level_name text,
  entry numeric,
  stop_loss numeric,
  take_profit numeric,
  rr_ratio numeric,
  status text not null default 'ACTIVE',
  bias text,
  notes text,
  fingerprint text unique,
  confirmation_deadline timestamptz,
  expiry_at timestamptz,
  settled_at timestamptz,
  result_note text,
  meta jsonb not null default '{}'::jsonb
);

create index if not exists idx_trade_ideas_created_at on trade_ideas (created_at desc);
create index if not exists idx_trade_ideas_status on trade_ideas (status);
