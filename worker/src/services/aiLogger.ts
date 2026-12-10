import type { Env } from '../platform';

export type AiErrorCategory = 'timeout' | 'rate_limit' | 'http_4xx' | 'http_5xx' | 'invalid_response' | 'empty_response' | 'provider_error';

export class AiProviderError extends Error {
  constructor(
    readonly category: AiErrorCategory,
    readonly provider?: string,
    readonly model?: string,
    readonly status?: number,
  ) {
    super(category);
    this.name = 'AiProviderError';
  }
}

export function aiErrorCategoryFromStatus(status: number): AiErrorCategory {
  if (status === 429) return 'rate_limit';
  if (status >= 500) return 'http_5xx';
  if (status >= 400) return 'http_4xx';
  return 'provider_error';
}

export function safeAiErrorCategory(error: unknown): AiErrorCategory {
  if (error instanceof AiProviderError) return error.category;
  if (error instanceof DOMException && error.name === 'AbortError') return 'timeout';
  const raw = error instanceof Error ? error.message.toLowerCase() : String(error || '').toLowerCase();
  if (raw.includes('timeout') || raw.includes('aborted')) return 'timeout';
  if (raw.includes('invalid json') || raw.includes('invalid_response') || raw.includes('shape')) return 'invalid_response';
  return 'provider_error';
}

export function safeAiErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error || 'Unknown AI worker error');
  return raw
    .replace(/Bearer[:\s]+(?:\\?["'])?[^\s"'\\]+(?:\\?["'])?/gi, 'Bearer [redacted]')
    .replace(/Bearer[:\s]+["']?[^\s"']+["']?/gi, 'Bearer [redacted]')
    .replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/AIza[0-9A-Za-z-_]{16,64}/g, '[redacted]')
    .replace(/tvly-[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/sbp_[A-Za-z0-9_]+/g, '[redacted]')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .slice(0, 480);
}

/**
 * Some refusals are not noise: they mean a model is switched off until somebody does one thing. Those get said in
 * words a person can act on, because a raw 5016 tells an admin nothing.
 */
export function describeAiFailure(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error || '');
  if (/5016|submit the prompt ['\u2018]?agree|Community License/i.test(raw)) {
    return `Licence is missing: Cloudflare Workers AI refused this model until the licence for it is accepted on the account (error 5016). ${safeAiErrorMessage(raw).slice(0, 200)}`;
  }
  return safeAiErrorMessage(error);
}

export async function logAiPerformance(env: Env, authHeader: string, data: {
  user_id: string;
  operation: string;
  provider: string;
  model?: string;
  chunk_count?: number;
  total_pages?: number;
  status: 'success' | 'error';
  latency_ms: number;
  error_message?: string;
  error_category?: AiErrorCategory;
}) {
  if (env.SUPABASE_URL.includes('placeholder')) return;
  // The caller is already authenticated and their uid is in `data.user_id`. Their token is not a
  // PostgREST credential (a phone signs in with a Firebase token), so forwarding it meant every
  // mobile request went unrecorded. The worker's own credential writes the row.
  const bearer = env.SUPABASE_SERVICE_ROLE_KEY ? `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` : authHeader;
  try {
    const response = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/ai_performance_logs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': env.SUPABASE_ANON_KEY,
        'Authorization': bearer,
      },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      const details = (await response.text()).slice(0, 280);
      console.error('AI performance logging rejected', response.status, details);
    }
  } catch (e) {
    console.error('Logging failed', e);
  }
}

/**
 * A model-backed request refused because the caller has no account. Written with the service key
 * because there is no session to write as, and written at all so a later look can tell whether real
 * visitors were hitting the gate or only abusers. The path and the IP are the whole record.
 */
export async function logGuestAiRefusal(env: Env, path: string, ip: string): Promise<void> {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || env.SUPABASE_URL.includes('placeholder')) return;
  try {
    const response = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/ai_performance_logs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        user_id: 'guest',
        operation: 'ai_guest_refused',
        provider: 'none',
        model: path.slice(0, 100),
        status: 'refused',
        latency_ms: 0,
        error_message: `ip=${ip}`.slice(0, 200),
        error_category: 'account_required',
      }),
    });
    if (!response.ok) {
      const details = (await response.text()).slice(0, 200);
      console.error('Guest refusal logging rejected', response.status, details);
    }
  } catch (e) {
    console.error('Guest refusal logging failed', e);
  }
}
