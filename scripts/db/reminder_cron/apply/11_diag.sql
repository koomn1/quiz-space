select to_char(created_at at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24') as cairo_hour,
       count(*) as events,
       count(distinct user_id) as users
from push_notification_events
where title = 'daily_engagement_reminder'
  and created_at >= now() - interval '3 days'
group by 1
order by 1;
