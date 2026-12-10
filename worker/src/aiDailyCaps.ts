/**
 * Daily per-user caps for the model-calling AI endpoints.
 *
 * The counts are read from ai_performance_logs, which the AI routes already write on success, so this
 * adds no table and no schema. A cap here is about the bill, not about behaviour: one signed-in
 * account must not be able to loop a 500-question generation or a document extraction all day.
 *
 * When the counter cannot be read the request is allowed and the failure is logged loudly, the same
 * trade the Cosmo cap makes: an unreachable counter must not take the product down for everyone.
 */
import type { Env } from './platform';

export type AiCapKind = 'generation' | 'explain' | 'essay_grade';

/** Operations in ai_performance_logs that count toward each cap. */
const OPERATIONS_BY_KIND: Record<AiCapKind, string[]> = {
  generation: ['generation', 'extraction_text'],
  explain: ['explain'],
  essay_grade: ['essay_grade'],
};

export const AI_DAILY_CAPS: Record<AiCapKind, number> = {
  generation: 40,
  explain: 150,
  essay_grade: 60,
};

export const AI_CAP_MESSAGES: Record<AiCapKind, string> = {
  generation:
    'وصلت للحد اليومي لإنشاء الاختبارات واستخراج الأسئلة بالذكاء الاصطناعي (40 طلب في اليوم). الحد بيتجدد بعد منتصف الليل بتوقيت UTC.',
  explain:
    'وصلت للحد اليومي لشرح الأسئلة بالذكاء الاصطناعي (150 طلب في اليوم). الحد بيتجدد بعد منتصف الليل بتوقيت UTC.',
  essay_grade:
    'وصلت للحد اليومي لتصحيح الأسئلة المقالية بالذكاء الاصطناعي (60 طلب في اليوم). الحد بيتجدد بعد منتصف الليل بتوقيت UTC.',
};

/**
 * One shape with optional fields rather than a discriminated union: this file is typechecked by more
 * than one config, and a union only narrows under strictNullChecks. Reading `cap.message` has to be
 * legal wherever it is compiled.
 */
export interface AiCapVerdict {
  ok: boolean;
  /** How many the account had used today, when the counter could be read. */
  used?: number | null;
  /** Present only when ok is false. */
  status?: number;
  code?: string;
  message?: string;
}

function startOfUtcDay(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

async function countToday(env: Env, userId: string, kind: AiCapKind): Promise<number | null> {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !env.SUPABASE_URL || env.SUPABASE_URL.includes('placeholder')) return null;
  const operations = OPERATIONS_BY_KIND[kind];
  const filter = operations.length === 1 ? `eq.${operations[0]}` : `in.(${operations.join(',')})`;
  const url =
    `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/ai_performance_logs` +
    `?select=id&user_id=eq.${encodeURIComponent(userId)}&operation=${encodeURIComponent(filter)}` +
    `&created_at=gte.${encodeURIComponent(startOfUtcDay())}`;
  try {
    const response = await fetch(url, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: 'count=exact', Range: '0-0' },
    });
    if (!response.ok) return null;
    const total = Number((response.headers.get('content-range') || '').split('/')[1]);
    return Number.isFinite(total) ? total : null;
  } catch (error) {
    console.error('ai daily cap count threw', { kind, error });
    return null;
  }
}

/** Refuses a request that would go over its daily cap. Fails open, loudly, when it cannot count. */
export async function checkAiDailyCap(env: Env, userId: string, kind: AiCapKind): Promise<AiCapVerdict> {
  const used = await countToday(env, userId, kind);
  if (used === null) {
    console.error('ai daily cap unavailable, allowing the request (fail-open)', { user_id: userId, kind });
    return { ok: true, used: null };
  }
  if (used >= AI_DAILY_CAPS[kind]) {
    return { ok: false, status: 429, code: `${kind}_daily_limit`, message: AI_CAP_MESSAGES[kind] };
  }
  return { ok: true, used };
}
