do $do$ begin
  if exists (select 1 from cron.job where jobname = 'daily-engagement-reminder') then
    perform cron.unschedule('daily-engagement-reminder');
  end if;
end $do$;
