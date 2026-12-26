-- First apply migrations/20261203_check_in_reminders.sql.
-- In Supabase Vault, store:
--   clearpth_site_url = https://www.clearpth.io
--   clearpth_check_in_reminders_cron_secret = CHECK_IN_REMINDERS_CRON_SECRET from Vercel
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'clearpth-evening-check-in',
  '* * * * *',
  $job$
    select net.http_post(
      url := rtrim(site.decrypted_secret, '/') || '/api/check-in-reminder/deliver',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || secret.decrypted_secret,
        'Content-Type', 'application/json'
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 55000
    )
    from vault.decrypted_secrets site
    cross join vault.decrypted_secrets secret
    where site.name = 'clearpth_site_url'
      and secret.name = 'clearpth_check_in_reminders_cron_secret';
  $job$
);
