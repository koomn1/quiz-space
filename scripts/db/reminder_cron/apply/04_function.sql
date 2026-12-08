create or replace function private.fire_daily_engagement_reminder()
returns bigint
language plpgsql
security definer
set search_path = public, net, vault
as $fn$
declare
  s text;
  r bigint;
begin
  select decrypted_secret into s from vault.decrypted_secrets where name = 'promotion_cron_secret';
  if s is null then
    raise exception 'promotion_cron_secret missing from vault';
  end if;
  select net.http_post(
    url := 'https://eqfrxrsstatryaetgerw.supabase.co/functions/v1/send-daily-engagement-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-promotion-cron-secret', s),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  ) into r;
  return r;
end;
$fn$;
