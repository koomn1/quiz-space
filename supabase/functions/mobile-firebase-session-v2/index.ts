import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { decodeProtectedHeader, importX509, jwtVerify, type JWTPayload } from "https://esm.sh/jose@5.10.0";

type FirebaseClaims = JWTPayload & {
  user_id?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
};

type ServiceContext = {
  client: SupabaseClient;
  firebaseProjectId: string;
};

type CertificateCache = {
  expiresAt: number;
  certificates: Record<string, string>;
};

const MAX_EMAIL_LENGTH = 320;
const MAX_UID_LENGTH = 256;
const MAX_QUIZ_ID_LENGTH = 256;

// The web create flow's own limits, kept identical so the app accepts exactly
// what the site accepts: the bucket, the 12 MB cap and the same document types.
const EXTRACTION_UPLOAD_BUCKET = "quiz-extraction-uploads";
const MAX_EXTRACTION_BYTES = 12 * 1024 * 1024;
const EXTRACTION_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/markdown",
]);
const MAX_NAME_LENGTH = 160;
const MAX_PHOTO_LENGTH = 2_048;
const MAX_DESCRIPTION_LENGTH = 4_000;
const MAX_CATEGORY_LENGTH = 80;
const MAX_QUESTIONS = 200;
const MAX_QUESTION_LENGTH = 2_000;
const MAX_OPTION_LENGTH = 800;
const MAX_EXPLANATION_LENGTH = 4_000;
const MAX_ANSWERS = 200;
const MAX_FEEDBACK_LENGTH = 2_000;
const MAX_ATTEMPT_KEY_LENGTH = 120;
const MAX_STARS_EXCHANGE = 100_000;
const MINI_GAMES = ["secret_word", "cosmic_match", "spin_wheel"];
const MAX_GAME_SCORE = 1000000;
const MAX_GAME_LEVEL = 9_999;
const MAX_GAME_STARS = 3;
const certificateUrl = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
let certificateCache: CertificateCache | null = null;

function response(body: Record<string, unknown>, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "authorization, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
    },
  });
}

function genericFailure(status = 401): Response {
  return response({ error: "تعذر تأمين جلسة QuizSpace." }, status);
}

function boundedString(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

function readBearer(request: Request): string | null {
  const value = request.headers.get("Authorization") ?? "";
  if (!value.startsWith("Bearer ")) return null;
  const token = value.slice("Bearer ".length).trim();
  return token.length >= 100 && token.length <= 16_384 ? token : null;
}

async function getCertificates(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certificateCache && certificateCache.expiresAt > now + 30_000) {
    return certificateCache.certificates;
  }

  const fetched = await fetch(certificateUrl, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!fetched.ok) throw new Error("firebase_certificates_unavailable");

  const certificates = await fetched.json() as Record<string, string>;
  const maxAge = Number(fetched.headers.get("cache-control")?.match(/max-age=(\d+)/i)?.[1] ?? "300");
  certificateCache = {
    certificates,
    expiresAt: now + Math.max(60, Math.min(maxAge, 3_600)) * 1_000,
  };
  return certificates;
}

async function verifyFirebaseToken(token: string, projectId: string): Promise<FirebaseClaims> {
  const header = decodeProtectedHeader(token);
  if (header.alg !== "RS256" || typeof header.kid !== "string") {
    throw new Error("firebase_token_algorithm_invalid");
  }

  const certificates = await getCertificates();
  const certificate = certificates[header.kid];
  if (!certificate) throw new Error("firebase_certificate_not_found");

  const verified = await jwtVerify(token, await importX509(certificate, "RS256"), {
    algorithms: ["RS256"],
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
    clockTolerance: 10,
  });
  const claims = verified.payload as FirebaseClaims;
  const email = boundedString(claims.email, MAX_EMAIL_LENGTH).toLowerCase();
  const uid = boundedString(claims.user_id ?? claims.sub, MAX_UID_LENGTH);
  if (!uid || !email || claims.email_verified !== true) {
    throw new Error("firebase_email_not_verified");
  }
  if (!claims.sub || claims.sub !== uid) throw new Error("firebase_subject_invalid");
  return { ...claims, email, user_id: uid, sub: uid };
}

function createServiceContext(): ServiceContext {
  const url = Deno.env.get("SUPABASE_URL")?.trim();
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
  const firebaseProjectId = (Deno.env.get("FIREBASE_PROJECT_ID")?.trim() || "quiz--space").slice(0, 128);
  if (!url || !serviceRoleKey || !firebaseProjectId) throw new Error("server_configuration_missing");
  return {
    client: createClient(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    }),
    firebaseProjectId,
  };
}

async function resolveQuizSpaceUid(context: ServiceContext, claims: FirebaseClaims): Promise<{ uid: string; created: boolean }> {
  const firebaseUid = boundedString(claims.user_id ?? claims.sub, MAX_UID_LENGTH);
  const email = boundedString(claims.email, MAX_EMAIL_LENGTH).toLowerCase();
  if (!firebaseUid || !email) throw new Error("identity_missing");

  const rawPhoto = boundedString(claims.picture, MAX_PHOTO_LENGTH);
  let photoUrl = "";
  if (rawPhoto) {
    try {
      const parsed = new URL(rawPhoto);
      if (parsed.protocol === "https:") photoUrl = parsed.toString();
    } catch {
      photoUrl = "";
    }
  }

  const { data, error } = await context.client.rpc("resolve_mobile_firebase_identity", {
    p_firebase_project_id: context.firebaseProjectId,
    p_firebase_uid: firebaseUid,
    p_verified_email: email,
    p_name: boundedString(claims.name, MAX_NAME_LENGTH),
    p_photo_url: photoUrl,
  });
  if (error) {
    const message = error.message || "";
    if (message.includes("ambiguous_legacy_email")) throw new Error("ambiguous_legacy_email");
    if (message.includes("identity_conflict")) throw new Error("identity_conflict");
    if (message.includes("identity_missing")) throw new Error("identity_missing");
    throw new Error("identity_resolution_failed");
  }

  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  const uid = boundedString(row?.app_user_uid, MAX_UID_LENGTH);
  if (!uid) throw new Error("identity_resolution_failed");
  return { uid, created: row?.created === true };
}

async function loadProfile(context: ServiceContext, appUid: string): Promise<Record<string, unknown>> {
  const [userResult, quizResult, completionResult] = await Promise.all([
    context.client
      .from("users")
      .select("uid, custom_id, name, bio, location, photo_url, active_frame_id, is_premium, is_lifetime, is_founder, renewal_date, plan_id, is_admin, plan_name, xp")
      .eq("uid", appUid)
      .limit(1),
    context.client
      .from("quizzes")
      .select("id, title, description")
      .eq("creator_id", appUid)
      .order("created_at", { ascending: false })
      .limit(50),
    context.client
      .from("completions")
      .select("score, total_questions, created_at")
      .eq("taker_id", appUid)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  if (userResult.error || quizResult.error || completionResult.error) throw new Error("profile_load_failed");
  const user = userResult.data?.[0];
  if (!user) throw new Error("profile_not_found");
  return {
    user,
    quizzes: quizResult.data ?? [],
    completions: completionResult.data ?? [],
  };
}

function normalizeQuestions(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_QUESTIONS) throw new Error("invalid_questions");
  return value.map((rawQuestion) => {
    if (!rawQuestion || typeof rawQuestion !== "object" || Array.isArray(rawQuestion)) throw new Error("invalid_questions");
    const question = rawQuestion as Record<string, unknown>;
    const text = boundedString(question.question ?? question.questionText ?? question.text, MAX_QUESTION_LENGTH);
    const rawOptions = question.options;
    if (!text || !Array.isArray(rawOptions) || rawOptions.length < 2 || rawOptions.length > 8) throw new Error("invalid_questions");
    const options = rawOptions.map((option) => boundedString(option, MAX_OPTION_LENGTH));
    if (options.some((option) => !option)) throw new Error("invalid_questions");

    const rawCorrect = question.correctAnswer ?? question.correct_answer;
    let correctAnswer = boundedString(rawCorrect, MAX_OPTION_LENGTH);
    const numericIndex = typeof rawCorrect === "number" || /^\d+$/.test(correctAnswer) ? Number(rawCorrect) : -1;
    if (numericIndex >= 0 && numericIndex < options.length) correctAnswer = options[numericIndex];
    if (!correctAnswer || !options.includes(correctAnswer)) throw new Error("invalid_questions");

    const normalized: Record<string, unknown> = {
      question: text,
      options,
      correctAnswer,
    };
    const explanation = boundedString(question.explanation, MAX_EXPLANATION_LENGTH);
    const imageUrl = boundedString(question.imageUrl ?? question.image_url, MAX_PHOTO_LENGTH);
    if (explanation) normalized.explanation = explanation;
    if (imageUrl) {
      let image: URL;
      try {
        image = new URL(imageUrl);
      } catch {
        throw new Error("invalid_questions");
      }
      if (image.protocol !== "https:") throw new Error("invalid_questions");
      normalized.imageUrl = image.toString();
    }
    return normalized;
  });
}

async function loadQuizDetails(context: ServiceContext, appUid: string, quizId: string): Promise<Record<string, unknown>> {
  const select = "id, title, description, questions, category, time_limit, creator_name, total_plays, avg_rating, distribution_routing, creator_id";
  const publicResult = await context.client
    .from("quizzes")
    .select(select)
    .eq("id", quizId)
    .eq("distribution_routing", "public")
    .limit(1);
  if (publicResult.error) throw new Error("quiz_lookup_failed");
  let quiz = publicResult.data?.[0] as Record<string, unknown> | undefined;
  if (!quiz) {
    const ownerResult = await context.client
      .from("quizzes")
      .select(select)
      .eq("id", quizId)
      .eq("creator_id", appUid)
      .limit(1);
    if (ownerResult.error) throw new Error("quiz_lookup_failed");
    quiz = ownerResult.data?.[0] as Record<string, unknown> | undefined;
  }
  if (!quiz) throw new Error("quiz_not_found");
  const questions = Array.isArray(quiz.questions) ? quiz.questions.slice(0, MAX_QUESTIONS) : [];
  // The key stays on the server. This path reads with the service role, so RLS
  // cannot protect the row: the app must never receive correctIndex or
  // correctAnswer before an attempt is stored. Instant feedback comes from
  // check_answer, and the answer itself from the review payload afterwards.
  const stripped = questions.map((question) => {
    if (!question || typeof question !== "object" || Array.isArray(question)) return question;
    const clean = { ...(question as Record<string, unknown>) };
    delete clean.correctIndex;
    delete clean.correct_index;
    delete clean.correctAnswer;
    delete clean.correct_answer;
    delete clean.explanation;
    return clean;
  });
  return { ...quiz, questions: stripped };
}

async function loadPublicQuizzes(context: ServiceContext, body: Record<string, unknown>): Promise<Record<string, unknown>[]> {
  const search = boundedString(body.search, 120);
  const category = boundedString(body.category, MAX_CATEGORY_LENGTH);
  const requestedLimit = Number(body.limit);
  const limit = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 40) : 20;
  let query = context.client
    .from("quizzes")
    .select("id, title, description, category, creator_id, creator_name, total_plays, avg_rating, created_at")
    .eq("distribution_routing", "public")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (category) query = query.eq("category", category);
  if (search) query = query.ilike("title", `%${escapeLike(search)}%`);
  const result = await query;
  if (result.error) throw new Error("public_quizzes_failed");
  return (result.data ?? []) as Record<string, unknown>[];
}

async function createQuiz(context: ServiceContext, appUid: string, claims: FirebaseClaims, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const title = boundedString(body.title, 160);
  const description = boundedString(body.description, MAX_DESCRIPTION_LENGTH);
  const category = boundedString(body.category, MAX_CATEGORY_LENGTH) || "عام";
  if (title.length < 2) throw new Error("invalid_quiz");
  const questions = normalizeQuestions(body.questions);
  const userResult = await context.client.from("users").select("name").eq("uid", appUid).limit(1);
  if (userResult.error || userResult.data?.length !== 1) throw new Error("profile_not_found");
  const creatorName = boundedString(userResult.data[0].name, MAX_NAME_LENGTH) || boundedString(claims.name, MAX_NAME_LENGTH) || "عضو QuizSpace";
  const quizId = `quiz-${crypto.randomUUID()}`;
  const inserted = await context.client.from("quizzes").insert({
    id: quizId,
    title,
    description,
    creator_id: appUid,
    creator_name: creatorName,
    questions,
    category,
    distribution_routing: "public",
    time_limit: 0,
  }).select("id, title, description, questions, category, time_limit, creator_name, total_plays, avg_rating, distribution_routing, creator_id").single();
  if (inserted.error || !inserted.data) throw new Error("quiz_create_failed");
  return inserted.data as Record<string, unknown>;
}

async function loadAdminOverview(context: ServiceContext, appUid: string): Promise<Record<string, number>> {
  const admin = await context.client.from("users").select("is_admin").eq("uid", appUid).limit(1);
  if (admin.error || admin.data?.length !== 1 || admin.data[0].is_admin !== true) throw new Error("admin_required");
  const [users, quizzes, completions] = await Promise.all([
    context.client.from("users").select("uid", { count: "exact", head: true }),
    context.client.from("quizzes").select("id", { count: "exact", head: true }),
    context.client.from("completions").select("id", { count: "exact", head: true }),
  ]);
  if (users.error || quizzes.error || completions.error) throw new Error("admin_overview_failed");
  return { users: users.count ?? 0, quizzes: quizzes.count ?? 0, completions: completions.count ?? 0 };
}

async function loadNotificationPreferences(context: ServiceContext, appUid: string): Promise<Record<string, boolean>> {
  const result = await context.client.from("user_notification_preferences").select("email_alerts, rank_updates, weekly_reports, push_enabled").eq("user_id", appUid).maybeSingle();
  if (result.error) throw new Error("notification_preferences_failed");
  const row = (result.data ?? {}) as Record<string, unknown>;
  return {
    email_alerts: row.email_alerts !== false,
    rank_updates: row.rank_updates !== false,
    weekly_reports: row.weekly_reports === true,
    push_enabled: row.push_enabled !== false,
  };
}

async function updateNotificationPreferences(context: ServiceContext, appUid: string, body: Record<string, unknown>): Promise<Record<string, boolean>> {
  const value = (key: string, fallback: boolean): boolean => typeof body[key] === "boolean" ? body[key] as boolean : fallback;
  const preferences = {
    user_id: appUid,
    email_alerts: value("email_alerts", true),
    rank_updates: value("rank_updates", true),
    weekly_reports: value("weekly_reports", false),
    push_enabled: value("push_enabled", true),
    updated_at: new Date().toISOString(),
  };
  const result = await context.client.from("user_notification_preferences").upsert(preferences, { onConflict: "user_id" }).select("email_alerts, rank_updates, weekly_reports, push_enabled").limit(1);
  if (result.error || result.data?.length !== 1) throw new Error("notification_preferences_failed");
  return result.data[0] as Record<string, boolean>;
}

const MAX_DEVICE_TOKEN_LENGTH = 4096;

/// The app never holds a Supabase session: every call arrives with a Firebase
/// ID token, so the device token is written here, on the resolved app uid,
/// rather than from the client.
async function registerDeviceToken(context: ServiceContext, appUid: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const token = boundedString(body.token, MAX_DEVICE_TOKEN_LENGTH);
  if (token.length < 20) throw new Error("device_token_invalid");
  const platform = boundedString(body.platform, 16) || "android";
  const appVersion = boundedString(body.app_version, 32) || null;
  const result = await context.client
    .from("device_tokens")
    .upsert(
      { user_id: appUid, token, platform, app_version: appVersion, last_seen_at: new Date().toISOString() },
      { onConflict: "token" },
    )
    .select("id")
    .limit(1);
  if (result.error || !result.data?.length) throw new Error("device_token_register_failed");
  return { registered: true, id: (result.data[0] as Record<string, unknown>).id };
}

async function unregisterDeviceToken(context: ServiceContext, appUid: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const token = boundedString(body.token, MAX_DEVICE_TOKEN_LENGTH);
  if (token.length < 20) throw new Error("device_token_invalid");
  const result = await context.client.from("device_tokens").delete().eq("token", token).eq("user_id", appUid);
  if (result.error) throw new Error("device_token_unregister_failed");
  return { unregistered: true };
}

async function updateProfile(context: ServiceContext, appUid: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const name = boundedString(body.name, MAX_NAME_LENGTH);
  const bio = boundedString(body.bio, 2_000);
  const location = boundedString(body.location, 160);
  if (name.length < 1) throw new Error("invalid_profile");
  const updated = await context.client
    .from("users")
    .update({ name, bio, location, updated_at: new Date().toISOString() })
    .eq("uid", appUid)
    .select("uid, custom_id, name, bio, location, photo_url, is_premium, is_founder, xp")
    .limit(1);
  if (updated.error || updated.data?.length !== 1) throw new Error("profile_update_failed");
  return updated.data[0] as Record<string, unknown>;
}

async function submitQuizAttempt(context: ServiceContext, appUid: string, claims: FirebaseClaims, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const quizId = boundedString(body.quiz_id, MAX_QUIZ_ID_LENGTH);
  const rawAnswers = body.answers;
  if (!quizId || !Array.isArray(rawAnswers) || rawAnswers.length > MAX_ANSWERS) throw new Error("invalid_attempt");

  const quiz = await loadQuizDetails(context, appUid, quizId);
  const questions = Array.isArray(quiz.questions) ? quiz.questions : [];
  if (questions.length < 1 || questions.length > MAX_QUESTIONS || rawAnswers.length !== questions.length) {
    throw new Error("invalid_attempt");
  }

  // The mobile client may send an option index or the selected option text.
  // Normalize to indexes here; the database grades them against private keys.
  const answers = questions.map((rawQuestion, index) => {
    if (!rawQuestion || typeof rawQuestion !== "object" || Array.isArray(rawQuestion)) throw new Error("invalid_attempt");
    const question = rawQuestion as Record<string, unknown>;
    const options = Array.isArray(question.options)
      ? question.options.map((item) => boundedString(item, MAX_OPTION_LENGTH))
      : [];
    const submitted = rawAnswers[index];
    if (submitted === null || submitted === undefined || submitted === "") return null;

    if (typeof submitted === "number" && Number.isInteger(submitted)) {
      if (submitted < 0 || submitted >= options.length) throw new Error("invalid_attempt");
      return submitted;
    }

    const answerText = boundedString(submitted, MAX_OPTION_LENGTH);
    const answerIndex = options.indexOf(answerText);
    if (answerIndex < 0) throw new Error("invalid_attempt");
    return answerIndex;
  });

  const userResult = await context.client.from("users").select("name").eq("uid", appUid).limit(1);
  if (userResult.error || userResult.data?.length !== 1) throw new Error("profile_not_found");
  const takerName = boundedString(userResult.data[0].name, MAX_NAME_LENGTH)
    || boundedString(claims.name, MAX_NAME_LENGTH)
    || "عضو QuizSpace";
  const ratingValue = body.rating == null || body.rating === "" ? null : Number(body.rating);
  const rating = ratingValue !== null && Number.isInteger(ratingValue) && ratingValue >= 1 && ratingValue <= 5
    ? ratingValue
    : null;
  const feedback = boundedString(body.feedback, MAX_FEEDBACK_LENGTH);
  // The RPC is idempotent on this key, so a retried save of one attempt returns
  // the completion already stored instead of writing a second one. A key that is
  // not usable is dropped rather than rejected: the save itself must still land.
  const rawAttemptKey = typeof body.client_attempt_key === "string" ? body.client_attempt_key.trim() : "";
  const clientAttemptKey = rawAttemptKey.length >= 8 && rawAttemptKey.length <= MAX_ATTEMPT_KEY_LENGTH
    ? rawAttemptKey
    : null;

  const result = await context.client.rpc("submit_mobile_quiz_attempt_v2", {
    p_quiz_id: quizId,
    p_taker_id: appUid,
    p_taker_name: takerName,
    p_answers: answers,
    p_rating: rating,
    p_feedback: feedback,
    p_client_attempt_key: clientAttemptKey,
  });
  if (result.error || !result.data) throw new Error("attempt_save_failed");
  const row = Array.isArray(result.data) ? result.data[0] : result.data;
  return typeof row === "object" && row !== null ? row as Record<string, unknown> : { total_questions: questions.length };
}

async function loadQuizTakers(context: ServiceContext, appUid: string, quizId: string): Promise<unknown[]> {
  const quiz = await context.client
    .from("quizzes")
    .select("id")
    .eq("id", quizId)
    .eq("creator_id", appUid)
    .limit(1);
  if (quiz.error) throw new Error("quiz_lookup_failed");
  if (quiz.data?.length !== 1) throw new Error("quiz_not_owned");

  const takers = await context.client.rpc("get_quiz_takers_unique", { p_quiz_id: quizId });
  if (takers.error || !Array.isArray(takers.data)) throw new Error("takers_load_failed");
  return takers.data.slice(0, 500).map((item: Record<string, unknown>) => ({
    taker_name: boundedString(item.taker_name, MAX_NAME_LENGTH) || "عضو بدون اسم",
    best_score: item.best_score,
    total_questions: item.total_questions,
    attempts_count: item.attempts_count,
    last_attempt_at: item.last_attempt_at,
  }));
}

/**
 * The star bank, read for the signed-in app user. The app cannot read
 * user_reward_balances itself: its Supabase client carries a Firebase token,
 * and the balance is keyed by the app user id this function resolves.
 */
/**
 * Stars for a finished arcade game, credited to the signed-in app user. The
 * caps live in the database, not here: three stars a level, nine a day per
 * game, and the same event keys the web writes, so the two cannot farm each
 * other. The secret word keeps its own function and ledger type, as on the web.
 */
/** Plays left today per game, as the database counts them. */
async function loadMiniGameAllowances(context: ServiceContext, appUid: string): Promise<Record<string, unknown>> {
  const result = await context.client.rpc("mobile_mini_game_allowances", { p_user: appUid });
  if (result.error || !result.data) throw new Error("mini_game_allowance_failed");
  return result.data as Record<string, unknown>;
}

/**
 * Records a finished run and returns what the database paid for it. The app
 * sends only the score: the day, the daily limit, the reward and the payout are
 * the row's, exactly as on the web.
 */
async function claimMiniGamePlay(context: ServiceContext, appUid: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const game = boundedString(body.game, 40);
  if (!game || !MINI_GAMES.includes(game)) throw new Error("invalid_game");

  // A game's own score, not a quiz result: the board is played on the device and
  // the database turns the score into coins and XP. Quiz answers are graded
  // server-side and never send a score from here.
  const rawScore = body.score;
  const gameScore = typeof rawScore === "number" && Number.isFinite(rawScore)
    ? Math.trunc(rawScore)
    : typeof rawScore === "string" && /^[0-9]{1,7}$/.test(rawScore) ? Number(rawScore) : Number.NaN;
  if (!Number.isInteger(gameScore) || gameScore < 0 || gameScore > MAX_GAME_SCORE) throw new Error("invalid_score");

  const result = await context.client.rpc("mobile_claim_mini_game_play", { p_user: appUid, p_game: game, p_score: gameScore });
  if (result.error) {
    const message = `${result.error.message || ""}`;
    if (message.includes("unknown_game")) throw new Error("invalid_game");
    throw new Error("mini_game_play_failed");
  }
  const row = (result.data ?? {}) as Record<string, unknown>;
  return {
    ok: row.ok === true,
    reason: typeof row.reason === "string" ? row.reason : null,
    score: Number(row.score || 0),
    coins_awarded: Number(row.coins_awarded || 0),
    xp_awarded: Number(row.xp_awarded || 0),
    coins: Number(row.coins || 0),
    points: Number(row.points || 0),
    level: Number(row.level || 1),
    xp: Number(row.xp || 0),
    allowance: row.allowance ?? null,
  };
}

async function awardGameStars(context: ServiceContext, appUid: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const game = boundedString(body.game, 40);
  if (!game) throw new Error("invalid_game");

  const rawLevel = body.level;
  const level = typeof rawLevel === "number" && Number.isInteger(rawLevel) ? rawLevel : typeof rawLevel === "string" && /^[0-9]{1,4}$/.test(rawLevel) ? Number(rawLevel) : Number.NaN;
  if (!Number.isInteger(level) || level < 1 || level > MAX_GAME_LEVEL) throw new Error("invalid_level");

  const rawStars = body.stars;
  const stars = typeof rawStars === "number" && Number.isInteger(rawStars) ? rawStars : typeof rawStars === "string" && /^[0-9]{1,2}$/.test(rawStars) ? Number(rawStars) : Number.NaN;
  if (!Number.isInteger(stars) || stars < 0 || stars > MAX_GAME_STARS) throw new Error("invalid_star_amount");

  const isSecretWord = game === "secret_word";
  const result = isSecretWord
    ? await context.client.rpc("mobile_award_secret_word_stars", { p_user: appUid, p_level: level, p_stars: stars })
    : await context.client.rpc("mobile_award_game_stars", { p_user: appUid, p_game: game, p_level: level, p_stars: stars });
  if (result.error) {
    const message = `${result.error.message || ""}`;
    if (message.includes("invalid_game")) throw new Error("invalid_game");
    if (message.includes("invalid_level")) throw new Error("invalid_level");
    if (message.includes("invalid_star_amount")) throw new Error("invalid_star_amount");
    throw new Error("reward_award_failed");
  }
  const row = (result.data ?? {}) as Record<string, unknown>;
  return {
    stars_awarded: Number(row.stars_awarded || 0),
    total_stars: Number(row.total_stars || 0),
    reason: typeof row.reason === "string" ? row.reason : null,
  };
}

/**
 * The daily wheel. The server rolls the prize and grants it; the app only learns
 * which slice won, so the wheel can never pay something the server did not.
 */
async function claimLuckyWheel(context: ServiceContext, appUid: string): Promise<Record<string, unknown>> {
  const result = await context.client.rpc("mobile_claim_lucky_wheel", { p_user: appUid });
  if (result.error) {
    const message = `${result.error.message || ""}`;
    if (message.includes("already_claimed_today")) return { claimed: false, already_claimed: true };
    if (message.includes("Authentication required")) throw new Error("invalid_user");
    throw new Error("lucky_wheel_failed");
  }
  const row = (result.data ?? {}) as Record<string, unknown>;
  const prize = (row.prize ?? {}) as Record<string, unknown>;
  return {
    claimed: row.claimed === true,
    already_claimed: false,
    segment_index: Number(row.segment_index ?? 0),
    prize_label: typeof prize.label === "string" ? prize.label : null,
    prize_type: typeof prize.type === "string" ? prize.type : null,
    prize_amount: Number(prize.amount ?? 0),
    coins_awarded: Number(row.coins_awarded ?? 0),
    points_awarded: Number(row.points_awarded ?? 0),
    coins: Number(row.coins ?? 0),
    points: Number(row.points ?? 0),
    stars_awarded: Number(row.stars_awarded ?? 0),
    claim_date: typeof row.claim_date === "string" ? row.claim_date : null,
  };
}

/** The daily mystery box, claimed for the signed-in app user. */
async function claimDailyGift(context: ServiceContext, appUid: string): Promise<Record<string, unknown>> {
  const result = await context.client.rpc("mobile_claim_daily_gift", { p_user: appUid });
  if (result.error) {
    const message = `${result.error.message || ""}`;
    if (message.includes("invalid_user")) throw new Error("invalid_user");
    throw new Error("daily_gift_failed");
  }
  const row = (result.data ?? {}) as Record<string, unknown>;
  return {
    claimed: row.claimed === true,
    day_number: Number(row.day_number || 0),
    streak: Number(row.streak || 0),
    points: Number(row.points || 0),
    coins: Number(row.coins || 0),
    claim_date: typeof row.claim_date === "string" ? row.claim_date : null,
  };
}

async function loadRewardBalance(context: ServiceContext, appUid: string): Promise<Record<string, number>> {
  const result = await context.client.rpc("mobile_reward_balance", { p_user: appUid });
  if (result.error || !result.data) throw new Error("reward_balance_failed");
  const row = result.data as Record<string, unknown>;
  return { stars: Number(row.stars || 0), coins: Number(row.coins || 0) };
}

/** Spends stars on coins at the store's fixed rate, for the signed-in app user. */
async function exchangeStarsForCoins(context: ServiceContext, appUid: string, body: Record<string, unknown>): Promise<Record<string, number>> {
  const raw = body.stars;
  const stars = typeof raw === "number" && Number.isInteger(raw) ? raw : typeof raw === "string" && /^[0-9]{1,6}$/.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isInteger(stars) || stars < 1 || stars > MAX_STARS_EXCHANGE) throw new Error("invalid_star_amount");

  const result = await context.client.rpc("mobile_exchange_stars_for_coins", { p_user: appUid, p_stars: stars });
  if (result.error) {
    const message = `${result.error.message || ""}`;
    if (message.includes("not_enough_stars")) throw new Error("not_enough_stars");
    if (message.includes("invalid_star_amount")) throw new Error("invalid_star_amount");
    throw new Error("reward_exchange_failed");
  }
  const row = (result.data ?? {}) as Record<string, unknown>;
  return {
    coins_awarded: Number(row.coins_awarded || 0),
    total_coins: Number(row.total_coins || 0),
    stars_left: Number(row.stars_left || 0),
  };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return response({}, 204);
  if (request.method !== "POST") return genericFailure(405);

  try {
    const token = readBearer(request);
    if (!token) return genericFailure();

    const context = createServiceContext();
    const claims = await verifyFirebaseToken(token, context.firebaseProjectId);
    const identity = await resolveQuizSpaceUid(context, claims);

    let body: Record<string, unknown>;
    try {
      const parsed = await request.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return genericFailure(400);
      body = parsed as Record<string, unknown>;
    } catch (_) {
      return genericFailure(400);
    }

    const action = boundedString(body.action, 32) || "bootstrap";
    if (action === "bootstrap") {
      return response({
        app_user_uid: identity.uid,
        created: identity.created,
        profile: await loadProfile(context, identity.uid),
      });
    }

    if (action === "quiz_takers") {
      const quizId = boundedString(body.quiz_id, MAX_QUIZ_ID_LENGTH);
      if (!quizId) return genericFailure(400);
      return response({ takers: await loadQuizTakers(context, identity.uid, quizId) });
    }

    if (action === "public_quizzes") {
      return response({ quizzes: await loadPublicQuizzes(context, body) });
    }

    if (action === "quiz_detail") {
      const quizId = boundedString(body.quiz_id, MAX_QUIZ_ID_LENGTH);
      if (!quizId) return genericFailure(400);
      return response({ quiz: await loadQuizDetails(context, identity.uid, quizId) });
    }

    if (action === "create_quiz") {
      return response({ quiz: await createQuiz(context, identity.uid, claims, body) }, 201);
    }

    if (action === "submit_attempt") {
      return response({ completion: await submitQuizAttempt(context, identity.uid, claims, body) }, 201);
    }

    if (action === "update_profile") {
      return response({ user: await updateProfile(context, identity.uid, body) });
    }

    if (action === "reward_balance") {
      return response({ balance: await loadRewardBalance(context, identity.uid) });
    }

    if (action === "exchange_stars_for_coins") {
      return response({ exchange: await exchangeStarsForCoins(context, identity.uid, body) });
    }

    if (action === "award_game_stars") {
      return response({ award: await awardGameStars(context, identity.uid, body) });
    }

    if (action === "claim_daily_gift") {
      return response({ gift: await claimDailyGift(context, identity.uid) });
    }

    if (action === "claim_lucky_wheel") {
      return response({ wheel: await claimLuckyWheel(context, identity.uid) });
    }

    if (action === "mini_game_allowance") {
      return response({ allowance: await loadMiniGameAllowances(context, identity.uid) });
    }

    if (action === "claim_mini_game_play") {
      return response({ play: await claimMiniGamePlay(context, identity.uid, body) }, 201);
    }

    if (action === "secret_word_progress") {
      // The ladder is the site's: the same rows, read through the same body.
      const result = await context.client.rpc("secret_word_progress_for", { p_actor_uid: identity.uid });
      if (result.error) return response({ error: "progress_unavailable", reason: result.error.message ?? "unknown" }, 503);
      return response({ progress: result.data ?? null });
    }

    if (action === "secret_word_clear_stage") {
      const stage = Number(body.stage);
      const score = Number(body.score);
      const hints = Number(body.hints_used ?? 0);
      const wrong = Number(body.wrong_attempts ?? 0);
      if (!Number.isInteger(stage) || stage < 1 || stage > 30 || !Number.isFinite(score)) return genericFailure(400);
      // The stars are the database's to work out from these two counts, exactly
      // as on the site, so a guessed password is never worth more than a clean
      // solve.
      const result = await context.client.rpc("secret_word_clear_stage_for", {
        p_actor_uid: identity.uid,
        p_stage: stage,
        p_score: Math.max(0, Math.min(1_000_000, Math.round(score))),
        p_hints: Math.max(0, Math.min(50, Math.round(hints))),
        p_wrong: Math.max(0, Math.min(50, Math.round(wrong))),
      });
      if (result.error) return response({ error: "clear_failed", reason: result.error.message ?? "unknown" }, 409);
      const cleared = (result.data ?? {}) as Record<string, unknown>;
      return response({ clear: cleared, progress: cleared.progress ?? null }, 201);
    }

    if (action === "secret_word_ack_ad") {
      const stage = Number(body.stage);
      if (!Number.isInteger(stage) || stage < 0 || stage > 30) return genericFailure(400);
      const result = await context.client.rpc("secret_word_ack_ad_for", { p_actor_uid: identity.uid, p_stage: stage });
      if (result.error) return response({ error: "ack_failed", reason: result.error.message ?? "unknown" }, 409);
      return response({ progress: result.data ?? null });
    }

    if (action === "store_items") {
      // The shelf is the site's table, read through one body: active rows in the
      // site's order, each with whether this member already owns it.
      const result = await context.client.rpc("store_items_for", { p_actor_uid: identity.uid });
      if (result.error) return response({ error: "store_unavailable", reason: result.error.message ?? "unknown" }, 503);
      return response({ items: result.data ?? [] });
    }

    if (action === "store_purchase_item") {
      const itemId = String(body.item_id ?? "").trim();
      if (!itemId || itemId.length > 120) return genericFailure(400);
      const result = await context.client.rpc("purchase_reward_item_for", { p_actor_uid: identity.uid, p_item_id: itemId });
      if (result.error) return response({ error: "purchase_failed", reason: result.error.message ?? "unknown" }, 409);
      return response({ purchase: result.data ?? null }, 201);
    }

    if (action === "delete_quiz") {
      const quizId = String(body.quiz_id ?? "").trim();
      if (!quizId || quizId.length > 120) return genericFailure(400);
      const result = await context.client.rpc("delete_owned_quiz_for", { p_actor_uid: identity.uid, p_quiz_id: quizId });
      if (result.error) return response({ error: "delete_failed", reason: result.error.message ?? "unknown" }, 409);
      return response({ deleted: result.data === true });
    }

    if (action === "quiz_edit_draft") {
      const quizId = boundedString(body.quiz_id, MAX_QUIZ_ID_LENGTH);
      if (!quizId) return genericFailure(400);
      const draft = await context.client.rpc("quiz_edit_draft_as", {
        p_actor_uid: identity.uid,
        p_quiz_id: quizId,
      });
      if (draft.error) {
        const message = draft.error.message || "";
        if (message.includes("not_owner")) return response({ error: "not_owner" }, 403);
        if (message.includes("quiz_not_found")) return response({ error: "quiz_not_found" }, 404);
        throw draft.error;
      }
      return response({ quiz: draft.data });
    }

    if (action === "update_quiz") {
      const quizId = boundedString(body.quiz_id, MAX_QUIZ_ID_LENGTH);
      if (!quizId) return genericFailure(400);
      const patch = body.patch;
      if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
        return response({ error: "missing_patch" }, 400);
      }
      const applied = await context.client.rpc("update_owned_quiz_as", {
        p_actor_uid: identity.uid,
        p_quiz_id: quizId,
        p_patch: patch,
      });
      if (applied.error) {
        const message = applied.error.message || "";
        if (message.includes("not_owner")) return response({ error: "not_owner" }, 403);
        if (message.includes("quiz_not_found")) return response({ error: "quiz_not_found" }, 404);
        if (message.includes("field_not_editable") || message.includes("questions_must_be_array")
          || message.includes("title_required") || message.includes("title_too_long")) {
          return response({ error: "invalid_patch" }, 400);
        }
        throw applied.error;
      }
      return response({ ok: true, quiz: (applied.data as Record<string, unknown> | null)?.quiz ?? null });
    }

    if (action === "notification_preferences") {
      if (body.write === true) return response({ preferences: await updateNotificationPreferences(context, identity.uid, body) });
      return response({ preferences: await loadNotificationPreferences(context, identity.uid) });
    }

    if (action === "register_device_token") {
      return response(await registerDeviceToken(context, identity.uid, body), 201);
    }

    if (action === "unregister_device_token") {
      return response(await unregisterDeviceToken(context, identity.uid, body));
    }

    if (action === "check_answer") {
      const quizId = boundedString(body.quiz_id, MAX_QUIZ_ID_LENGTH);
      const questionIndex = Number(body.question_index);
      const selectedIndex = Number(body.selected_index);
      if (!quizId || !Number.isInteger(questionIndex) || !Number.isInteger(selectedIndex)) return genericFailure(400);
      // The answer key never reaches the app: the server decides, and the app
      // gets back right or wrong plus the position the site's green check needs.
      // A daily quiz and an essay question are refused by the function itself.
      const check = await context.client.rpc("check_quiz_answer", {
        p_quiz_id: quizId,
        p_question_index: questionIndex,
        p_selected_index: selectedIndex,
        p_actor_uid: identity.uid,
      });
      if (check.error) {
        return response({ error: "check_failed", reason: check.error.message ?? "unknown" }, 409);
      }
      // A boolean only. The right option is not the client's business until the
      // attempt is stored, and the budget would otherwise let a caller walk the
      // key out one question at a time.
      const verdict = check.data as { correct?: unknown } | null;
      return response({ check: { correct: verdict?.correct === true } });
    }

    if (action === "extraction_upload_url") {
      // The app has no Supabase session, so it cannot write to the extraction
      // bucket itself. This hands it a signed URL for its own folder only, with
      // the same bucket, the same 12 MB cap and the same document types the web
      // create flow uses. The bytes then go straight to storage, which matters
      // on a mobile connection, and the worker creates the job as this user.
      const mimeType = boundedString(body.mime_type, 120).toLowerCase();
      const rawName = boundedString(body.file_name, 200);
      const byteSize = Number(body.byte_size);
      if (!EXTRACTION_MIME_TYPES.has(mimeType)) {
        return response({ error: "unsupported_file_type", mime_type: mimeType }, 415);
      }
      if (!Number.isInteger(byteSize) || byteSize <= 0 || byteSize > MAX_EXTRACTION_BYTES) {
        return response({ error: "file_too_large", max_bytes: MAX_EXTRACTION_BYTES }, 413);
      }
      const safeName = rawName.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120) || "source-document";
      const storagePath = `${identity.uid}/${crypto.randomUUID()}/${safeName}`;
      const signed = await context.client.storage.from(EXTRACTION_UPLOAD_BUCKET).createSignedUploadUrl(storagePath);
      if (signed.error || !signed.data) throw new Error("upload_url_failed");
      return response({
        upload: {
          path: storagePath,
          token: signed.data.token,
          signed_url: signed.data.signedUrl,
          bucket: EXTRACTION_UPLOAD_BUCKET,
          max_bytes: MAX_EXTRACTION_BYTES,
        },
      }, 201);
    }

    if (action === "admin_quiz_audit") {
      // Keys live in a private table, so the app cannot check them itself. The
      // actor is the uid verified from the Firebase token above, never a value
      // from the request body, and the database function gates on it again.
      const quizId = boundedString(body.quiz_id, 200);
      if (quizId === "") return response({ error: "missing_quiz_id" }, 400);
      const audit = await context.client.rpc("admin_quiz_audit_as", { p_actor: identity.uid, p_quiz_id: quizId });
      if (audit.error) {
        if ((audit.error.message || "").includes("not_admin")) return response({ error: "not_admin" }, 403);
        if ((audit.error.message || "").includes("quiz_not_found")) return response({ error: "quiz_not_found" }, 404);
        throw audit.error;
      }
      return response({ audit: audit.data });
    }

    if (action === "admin_quiz_key_problems") {
      const requested = Number(body.limit);
      const limit = Number.isInteger(requested) && requested > 0 ? Math.min(requested, 200) : 50;
      const problems = await context.client.rpc("admin_quiz_key_problems_as", { p_actor: identity.uid, p_limit: limit });
      if (problems.error) {
        if ((problems.error.message || "").includes("not_admin")) return response({ error: "not_admin" }, 403);
        throw problems.error;
      }
      return response({ problems: problems.data ?? [] });
    }

    if (action === "admin_quiz_edit") {
      const quizId = boundedString(body.quiz_id, 200);
      if (quizId === "") return response({ error: "missing_quiz_id" }, 400);
      const patch = body.patch;
      if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
        return response({ error: "missing_patch" }, 400);
      }
      const applied = await context.client.rpc("admin_quiz_apply_as", {
        p_actor: identity.uid,
        p_quiz_id: quizId,
        p_patch: patch,
      });
      if (applied.error) {
        const message = applied.error.message || "";
        if (message.includes("not_admin")) return response({ error: "not_admin" }, 403);
        if (message.includes("quiz_not_found")) return response({ error: "quiz_not_found" }, 404);
        if (message.includes("field_not_editable")) return response({ error: "field_not_editable" }, 400);
        if (message.includes("questions_must_be_array") || message.includes("title_required")) {
          return response({ error: "invalid_patch" }, 400);
        }
        throw applied.error;
      }
      return response({ ok: true, quiz: (applied.data as Record<string, unknown> | null)?.quiz ?? null });
    }

    if (action === "admin_overview") {
      return response({ overview: await loadAdminOverview(context, identity.uid) });
    }

    return genericFailure(400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    console.error("mobile-firebase-session failed", message || "unknown");
    // Do not expose tokens, claims, SQL, or server secrets in client responses.
    if (message === "firebase_token_algorithm_invalid" || message === "firebase_certificate_not_found" || message === "firebase_certificates_unavailable" || message === "firebase_subject_invalid" || message === "ERR_JWT_CLAIM_INVALID" || message === "ERR_JWS_SIGNATURE_VERIFICATION_FAILED") {
      return response({ error: "تعذر التحقق من جلسة Google. تأكد أن نسخة Android مرتبطة بنفس مشروع Firebase ثم حدّث التطبيق وحاول مرة أخرى." }, 401);
    }
    if (message === "firebase_email_not_verified") return response({ error: "أكد بريدك الإلكتروني في Google أولًا ثم سجّل الدخول مرة أخرى." }, 403);
    if (message === "identity_missing") return genericFailure(400);
    if (message === "ambiguous_legacy_email" || message === "identity_conflict") return response({ error: "تعذر ربط الحساب تلقائيًا. تواصل مع الدعم." }, 409);
    if (message === "quiz_not_owned" || message === "quiz_not_found") return genericFailure(404);
    if (message === "invalid_quiz" || message === "invalid_questions" || message === "invalid_attempt") return response({ error: "بيانات الاختبار أو المحاولة غير صالحة." }, 400);
    if (message === "attempt_save_failed") return response({ error: "تعذر حفظ المحاولة الآن. حاول مرة أخرى." }, 500);
    if (message === "invalid_game") return response({ error: "اللعبة غير معروفة." }, 400);
    if (message === "invalid_level") return response({ error: "مستوى اللعبة غير صالح." }, 400);
    if (message === "invalid_score") return response({ error: "نتيجة الجولة غير صالحة." }, 400);
    if (message === "mini_game_play_failed") return response({ error: "تعذر تسجيل الجولة دلوقتي. حاول مرة أخرى." }, 500);
    if (message === "mini_game_allowance_failed") return response({ error: "تعذر تحميل محاولاتك دلوقتي. حاول مرة أخرى." }, 500);
    if (message === "reward_award_failed") return response({ error: "تعذر تسجيل نجوم اللعبة دلوقتي. حاول مرة أخرى." }, 500);
    if (message === "invalid_star_amount") return response({ error: "عدد النجوم غير صالح." }, 400);
    if (message === "not_enough_stars") return response({ error: "معندكش نجوم كفاية للتحويل ده." }, 400);
    if (message === "reward_balance_failed" || message === "reward_exchange_failed") return response({ error: "تعذر تحديث النجوم دلوقتي. حاول مرة أخرى." }, 500);
    if (message === "invalid_profile") return response({ error: "بيانات البروفايل غير صالحة." }, 400);
    if (message === "profile_update_failed") return response({ error: "تعذر حفظ بيانات البروفايل الآن." }, 500);
    if (message === "public_quizzes_failed") return response({ error: "تعذر تحميل الاختبارات العامة الآن." }, 500);
    if (message === "notification_preferences_failed") return response({ error: "تعذر تحميل تفضيلات الإشعارات الآن." }, 500);
    if (message === "admin_required") return response({ error: "الصلاحية الإدارية مطلوبة." }, 403);
    if (message === "admin_overview_failed") return response({ error: "تعذر تحميل مؤشرات الإدارة الآن." }, 500);
    if (message === "identity_resolution_failed" || message === "users_lookup_failed" || message === "users_email_lookup_failed" || message === "profile_load_failed" || message === "profile_not_found") return response({ error: "تم التحقق من Google، لكن تعذر ربط الحساب بملف QuizSpace. حاول مرة أخرى بعد لحظات." }, 503);
    if (message === "users_insert_failed") return response({ error: "تم اختيار الحساب، لكن تعذر إنشاء ملف QuizSpace. حاول مرة أخرى." }, 503);
    if (message === "server_configuration_missing") return genericFailure(503);
    return genericFailure(500);
  }
});