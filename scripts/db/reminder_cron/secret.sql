do $do$ begin
  if exists (select 1 from vault.secrets where name = 'promotion_cron_secret') then
    perform vault.update_secret((select id from vault.secrets where name = 'promotion_cron_secret'), '__SECRET__');
  else
    perform vault.create_secret('__SECRET__', 'promotion_cron_secret', 'PROMOTION_CRON_SECRET used by the pg_cron daily reminder');
  end if;
end $do$;
