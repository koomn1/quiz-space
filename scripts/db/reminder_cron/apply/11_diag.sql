with s as (
  select count(*) filter (where origin = 'https://www.quiz-space.live') as primary_rows,
         count(distinct user_id) filter (where origin = 'https://www.quiz-space.live') as primary_users,
         count(*) as all_rows
  from push_subscriptions
), r as (
  select count(distinct user_id) as reminded_today
  from push_notification_events
  where title = 'daily_engagement_reminder'
    and created_at >= (date_trunc('day', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo')
), st as (
  select count(distinct user_id) as logged_in_today
  from user_streaks
  where left(last_login_date::text, 10) = to_char(now() at time zone 'UTC', 'YYYY-MM-DD')
)
select s.primary_rows, s.primary_users, s.all_rows, r.reminded_today, st.logged_in_today
from s, r, st;
