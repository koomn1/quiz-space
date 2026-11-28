-- Push notification pipeline (run by the project owner in the Supabase SQL editor).
-- 1) Fixes notification inserts that silently failed (missing id default, missing link
--    column, disallowed types) so more events reach the in-app history.
-- 2) Creates notification rows for wheel/points, premium activation and decisions,
--    and new premium requests (to every admin).
-- 3) Forwards every user-targeted notification row to the dispatch-notification-push
--    edge function through pg_net so it becomes an OS-level web push.
-- After running: fill the single row in public.app_push_config (see bottom of file).

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

ALTER TABLE public.notifications ALTER COLUMN id SET DEFAULT ('notif-' || gen_random_uuid()::text);
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS link TEXT;
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'info','community','system','promotion','lesson','weekly_task','direct_message',
  'quiz','reward','subscription','admin_alert'
));

-- Dispatch config: readable only by the service role / SECURITY DEFINER functions.
CREATE TABLE IF NOT EXISTS public.app_push_config (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  dispatch_url TEXT,
  dispatch_secret TEXT
);
INSERT INTO public.app_push_config (id) VALUES (1) ON CONFLICT DO NOTHING;
ALTER TABLE public.app_push_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_push_config FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.push_dispatch_on_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_url TEXT;
  v_secret TEXT;
BEGIN
  IF NEW.user_id IS NULL THEN RETURN NEW; END IF;
  SELECT dispatch_url, dispatch_secret INTO v_url, v_secret FROM public.app_push_config WHERE id = 1;
  IF v_url IS NULL OR v_url = '' OR v_secret IS NULL OR v_secret = '' THEN RETURN NEW; END IF;
  BEGIN
    PERFORM net.http_post(
      url := v_url,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-dispatch-secret', v_secret),
      body := jsonb_build_object('notification_id', NEW.id)
    );
  EXCEPTION WHEN OTHERS THEN
    NULL; -- never block the originating transaction
  END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.push_dispatch_on_notification() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_push_dispatch_on_notification ON public.notifications;
CREATE TRIGGER trg_push_dispatch_on_notification
  AFTER INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.push_dispatch_on_notification();

-- Helper used by the event triggers below.
CREATE OR REPLACE FUNCTION public.push_emit_notification(p_user_id TEXT, p_type TEXT, p_title TEXT, p_body TEXT, p_link TEXT)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, type, title, body, sender_name, link, is_read, created_at)
  VALUES (p_user_id, p_type, p_title, p_body, 'QuizSpace', p_link, false, now());
EXCEPTION WHEN OTHERS THEN
  NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.push_emit_notification(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- Points / coins added (includes the lucky wheel).
CREATE OR REPLACE FUNCTION public.trg_notify_rewards_ledger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_unit TEXT; v_title TEXT;
BEGIN
  IF COALESCE(NEW.amount, 0) <= 0 THEN RETURN NEW; END IF;
  v_unit := CASE WHEN NEW.type = 'coins' THEN 'عملة' ELSE 'نقطة' END;
  v_title := CASE WHEN COALESCE(NEW.description, '') LIKE '%عجلة الحظ%' THEN '🎡 فزت في عجلة الحظ!' ELSE '✨ تمت إضافة ' || v_unit || ' لحسابك' END;
  PERFORM public.push_emit_notification(NEW.user_id::text, 'reward', v_title,
    'حصلت على ' || NEW.amount::text || ' ' || v_unit || COALESCE(' · ' || NULLIF(NEW.description, ''), ''), '/#/rewards');
  RETURN NEW;
END;$$;
DROP TRIGGER IF EXISTS trg_notify_rewards_ledger ON public.rewards_ledger;
CREATE TRIGGER trg_notify_rewards_ledger AFTER INSERT ON public.rewards_ledger
  FOR EACH ROW EXECUTE FUNCTION public.trg_notify_rewards_ledger();

-- Premium / package activation.
CREATE OR REPLACE FUNCTION public.trg_notify_user_activation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(NEW.is_premium, false) AND (NOT COALESCE(OLD.is_premium, false) OR NEW.plan_name IS DISTINCT FROM OLD.plan_name) THEN
    PERFORM public.push_emit_notification(NEW.uid, 'subscription', '🎉 تم تفعيل باقتك',
      'تم تفعيل باقة ' || COALESCE(NULLIF(NEW.plan_name, ''), 'Premium') || ' على حسابك. استمتع بكل المزايا!', '/#/profile');
  END IF;
  RETURN NEW;
END;$$;
DROP TRIGGER IF EXISTS trg_notify_user_activation ON public.users;
CREATE TRIGGER trg_notify_user_activation AFTER UPDATE OF is_premium, plan_name ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.trg_notify_user_activation();

-- Premium requests: alert every admin on new requests, tell the user the decision.
CREATE OR REPLACE FUNCTION public.trg_notify_premium_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r RECORD;
BEGIN
  IF TG_OP = 'INSERT' THEN
    FOR r IN SELECT uid FROM public.users WHERE is_admin = true LOOP
      PERFORM public.push_emit_notification(r.uid, 'admin_alert', '🔔 طلب اشتراك جديد',
        COALESCE(NEW.name, 'مستخدم') || ' طلب باقة ' || COALESCE(NEW.plan_name, ''), '/#/admin');
    END LOOP;
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'rejected' THEN
      PERFORM public.push_emit_notification(NEW.user_id, 'subscription', 'تعذر قبول طلب الاشتراك',
        COALESCE(NULLIF(NEW.reject_reason, ''), 'راجع تفاصيل الطلب وحاول مرة أخرى.'), '/#/profile');
    ELSIF NEW.status = 'needs_info' THEN
      PERFORM public.push_emit_notification(NEW.user_id, 'subscription', 'طلب الاشتراك يحتاج معلومات إضافية',
        'افتح طلبك وأضف المعلومات المطلوبة.', '/#/profile');
    END IF;
  END IF;
  RETURN NEW;
END;$$;
DROP TRIGGER IF EXISTS trg_notify_premium_request ON public.premium_requests;
CREATE TRIGGER trg_notify_premium_request AFTER INSERT OR UPDATE OF status ON public.premium_requests
  FOR EACH ROW EXECUTE FUNCTION public.trg_notify_premium_request();

-- ============ OWNER STEP (run once, after deploying the edge function) ============
-- UPDATE public.app_push_config SET
--   dispatch_url = 'https://<PROJECT_REF>.supabase.co/functions/v1/dispatch-notification-push',
--   dispatch_secret = '<long random string; same value as the PUSH_DISPATCH_SECRET function secret>'
-- WHERE id = 1;
