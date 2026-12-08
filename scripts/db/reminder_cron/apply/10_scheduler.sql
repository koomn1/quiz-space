select current_setting('shared_preload_libraries') as preload,
       coalesce((select string_agg(distinct backend_type, ', ') from pg_stat_activity where backend_type ilike '%cron%'), 'none') as cron_backends;
