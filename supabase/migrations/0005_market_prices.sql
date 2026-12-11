-- Market price for brand-new MacBooks, looked up on demand (owner taps a button) and cached per config.
create table if not exists market_prices (
  config_key text primary key,          -- product|variant|ram|storage
  label text not null,
  price bigint,                         -- typical BDT price
  low bigint,
  high bigint,
  sources jsonb not null default '[]'::jsonb,  -- [{name, url, price}]
  note text,
  model_used text,
  fetched_at timestamptz not null default now()
);

-- Market price at the time a unit was listed
alter table units add column if not exists market_price bigint;
