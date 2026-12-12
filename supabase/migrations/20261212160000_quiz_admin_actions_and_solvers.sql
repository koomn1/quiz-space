-- Admin actions on a quiz, and the solver list a quiz's creator can read.
--
-- Functions only: no policy edits and no table changes. Each function reads the
-- caller's admin flag from the users row itself, so a browser cannot claim it, and
-- the owner path stays exactly as it is today: quizzes_update_own and
-- delete_owned_quiz are untouched.

-- A super admin edits any quiz. The owner keeps using the plain update that the
-- quizzes_update_own policy already allows.
CREATE OR REPLACE FUNCTION public.admin_update_quiz(p_quiz_id TEXT, p_payload JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin BOOLEAN := FALSE;
  v_rows INTEGER := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT is_admin INTO v_admin FROM users WHERE uid = auth.uid()::text;
  IF v_admin IS NOT TRUE THEN
    RAISE EXCEPTION 'not_admin';
  END IF;

  UPDATE quizzes SET
    title = COALESCE(p_payload->>'title', title),
    description = COALESCE(p_payload->>'description', description),
    category = COALESCE(p_payload->>'category', category),
    time_limit = COALESCE(NULLIF(p_payload->>'time_limit', '')::INTEGER, time_limit),
    questions = COALESCE(p_payload->'questions', questions)
  WHERE id = p_quiz_id;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_quiz(TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_quiz(TEXT, JSONB) TO authenticated;

-- A super admin deletes any quiz, attempts and all. The owner keeps
-- delete_owned_quiz.
CREATE OR REPLACE FUNCTION public.admin_delete_quiz(p_quiz_id TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin BOOLEAN := FALSE;
  v_rows INTEGER := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT is_admin INTO v_admin FROM users WHERE uid = auth.uid()::text;
  IF v_admin IS NOT TRUE THEN
    RAISE EXCEPTION 'not_admin';
  END IF;

  DELETE FROM quizzes WHERE id = p_quiz_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_quiz(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_quiz(TEXT) TO authenticated;

-- Who solved this quiz: the members, their best score, how many attempts they took
-- and when they last played. Readable only by the quiz's creator or an admin; anyone
-- else is refused inside the function, because completions_read_self_or_admin does
-- not let a creator read other people's rows.
--
-- A completion stores no elapsed time, so the list cannot show one. It shows the
-- score out of the quiz's questions, the number of attempts and the last date.
CREATE OR REPLACE FUNCTION public.quiz_solvers(p_quiz_id TEXT)
RETURNS TABLE (
  taker_id TEXT,
  taker_name TEXT,
  best_score INTEGER,
  total_questions INTEGER,
  attempts BIGINT,
  last_played_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_creator TEXT;
  v_admin BOOLEAN := FALSE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT creator_id INTO v_creator FROM quizzes WHERE id = p_quiz_id;
  IF v_creator IS NULL THEN
    RAISE EXCEPTION 'quiz_not_found';
  END IF;

  SELECT is_admin INTO v_admin FROM users WHERE uid = auth.uid()::text;
  IF v_admin IS NOT TRUE AND v_creator <> auth.uid()::text THEN
    RAISE EXCEPTION 'not_allowed';
  END IF;

  RETURN QUERY
    SELECT
      c.taker_id,
      COALESCE(NULLIF(u.name, ''), NULLIF(c.taker_name, ''), 'عضو')::TEXT AS taker_name,
      MAX(c.score)::INTEGER AS best_score,
      MAX(c.total_questions)::INTEGER AS total_questions,
      COUNT(*)::BIGINT AS attempts,
      MAX(c.created_at) AS last_played_at
    FROM completions c
    LEFT JOIN users u ON u.uid = c.taker_id
    WHERE c.quiz_id = p_quiz_id
    GROUP BY c.taker_id, COALESCE(NULLIF(u.name, ''), NULLIF(c.taker_name, ''), 'عضو')
    ORDER BY MAX(c.score) DESC NULLS LAST, MAX(c.created_at) DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.quiz_solvers(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.quiz_solvers(TEXT) TO authenticated;
