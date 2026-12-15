-- Full schema for a fresh database (already includes migrations 001 and 002).
-- Needed for gen_random_uuid() (already on in Supabase, safe to repeat)
create extension if not exists pgcrypto;

-- 1. USERS
create table if not exists users (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  email         text not null unique,
  password_hash text not null,
  is_pro        boolean not null default false,
  created_at    timestamptz not null default now()
);

-- 2. PLANS
create table if not exists plans (
  id               serial primary key,
  name             text not null,
  description      text,
  amount           integer not null check (amount >= 0),  -- smallest unit (paise)
  currency         text not null default 'inr',
  interval         text not null check (interval in ('month', 'year')),
  razorpay_plan_id text not null unique,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now()
);

-- 3. SUBSCRIPTIONS
create table if not exists subscriptions (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null references users(id) on delete cascade,
  plan_id                  integer not null references plans(id),
  razorpay_subscription_id text unique,
  status                   text not null default 'created'
                           check (status in ('created','authenticated','active','pending','halted',
                                             'cancelled','completed','expired','paused')),
  current_period_end       timestamptz,
  last_event_at            timestamptz,  -- time of the last Razorpay event applied
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create index if not exists idx_subscriptions_user_id on subscriptions(user_id);

-- Starter plans (replace the plan IDs with your real Razorpay plan IDs)
insert into plans (name, description, amount, interval, razorpay_plan_id)
values
  ('Pro Monthly', 'All Pro features, billed monthly', 49900,  'month', 'plan_REPLACE_MONTHLY'),
  ('Pro Yearly',  'All Pro features, billed yearly',  499900, 'year',  'plan_REPLACE_YEARLY')
on conflict (razorpay_plan_id) do nothing;
