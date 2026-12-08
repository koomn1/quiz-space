with c as (
  select (date_trunc('day', now() at time zone 'Africa/Cairo') + interval '14 hours') as today_14
), n as (
  select case when (today_14 at time zone 'Africa/Cairo') > now() then today_14 else today_14 + interval '1 day' end as cairo_14
  from c
)
select now() at time zone 'Africa/Cairo' as now_cairo,
       n.cairo_14 as next_fire_cairo,
       (n.cairo_14 at time zone 'Africa/Cairo') as next_fire_utc
from n;
