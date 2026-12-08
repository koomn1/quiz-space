select extname, extversion from pg_extension where extname in ('pg_cron','pg_net') order by extname;
