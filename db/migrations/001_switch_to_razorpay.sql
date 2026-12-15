-- Switch the tables from Stripe to Razorpay.
-- Run once in the Supabase SQL Editor. Safe to run again (it skips what is already done).
begin;

-- users: Razorpay subscriptions don't need a customer id
alter table users drop column if exists stripe_customer_id;

-- rename columns only if they still have the old names
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_name = 'plans' and column_name = 'stripe_price_id') then
    alter table plans rename column stripe_price_id to razorpay_plan_id;
  end if;

  if exists (select 1 from information_schema.columns
             where table_name = 'plans' and column_name = 'price_cents') then
    alter table plans rename column price_cents to amount;  -- smallest unit (paise)
  end if;

  if exists (select 1 from information_schema.columns
             where table_name = 'subscriptions' and column_name = 'stripe_subscription_id') then
    alter table subscriptions rename column stripe_subscription_id to razorpay_subscription_id;
  end if;
end $$;

-- plans: prices in INR (paise)
alter table plans alter column currency set default 'inr';
update plans set currency = 'inr', amount = 49900  where name = 'Pro Monthly';
update plans set currency = 'inr', amount = 499900 where name = 'Pro Yearly';
update plans set razorpay_plan_id = 'plan_REPLACE_MONTHLY'
  where name = 'Pro Monthly' and razorpay_plan_id like 'price_%';
update plans set razorpay_plan_id = 'plan_REPLACE_YEARLY'
  where name = 'Pro Yearly' and razorpay_plan_id like 'price_%';

-- subscriptions: use Razorpay's own status names
alter table subscriptions drop constraint if exists subscriptions_status_check;
update subscriptions set status = 'created'
  where status not in ('created','authenticated','active','pending','halted',
                       'cancelled','completed','expired','paused');
alter table subscriptions alter column status set default 'created';
alter table subscriptions add constraint subscriptions_status_check check (status in
  ('created','authenticated','active','pending','halted','cancelled','completed','expired','paused'));

commit;
