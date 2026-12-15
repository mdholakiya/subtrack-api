-- Remember the time of the last Razorpay event we applied, so older events arriving late are ignored.
alter table subscriptions add column if not exists last_event_at timestamptz;
