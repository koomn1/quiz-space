select cron.schedule(
  'daily-engagement-reminder',
  '0 11,12 * * *',
  'select private.fire_daily_engagement_reminder() where extract(hour from (now() at time zone ''Africa/Cairo''))::int = 14'
) as job_id;
