import type { Env } from './platform';
import { recordAiAttempt } from './services/aiModelTelemetry';
import { readProviderHealth, reportProviderOutcome } from './services/providerHealthClient';

export type ProviderMessage = { role: string; content: unknown };
export type ProviderOptions = {
  max_tokens?: number;
  temperature?: number;
  timeoutMs?: number;
  reasoning_effort?: 'low' | 'medium' | 'high';
  response_format?: { type: 'json_object' };
  validateResponse?: (text: string, provider: string, model: string) => void;
  /** Kept for callers that used to opt in. xKiro (the model Cosmo uses for reading images) is now the primary for every request. */
  preferXkiro?: boolean;
  /** Text-only chat and text-only file work: try Inception first and keep xKiro as the fallback. */
  preferInception?: boolean;
  /** Ask the provider not to spend the token budget on reasoning (needed for long structured JSON such as lessons). */
  noReasoning?: boolean;
  /**
   * Background work (the quiz classification sweep) tries the free tiers first and keeps the metered
   * providers as the last resort, so a housekeeping job never eats a student's generation quota.
   */
  preferFree?: boolean;
};

export const INCEPTION_MODEL = 'mercury-3';
export const XKIRO_VISION_MODEL = 'cohere/command-a-plus';
export const THINKING_REASONING_EFFORT = 'high' as const;

/**
 * Free-tier models behind the paid chain, so a spent quota on one provider stops a lesson instead of the app.
 * Every one of these is used only when its key exists: the chain grows by adding a secret, never by editing this
 * file. Model ids are the providers' own, checked against their model pages.
 */
export const CEREBRAS_VISION_MODEL = 'qwen-3.8-27b';
export const GROQ_VISION_MODEL = 'qwen/qwen3.8-27b';
/**
 * Groq's free tier meters output tokens per minute (1000 for the vision model) and rejects a request whose max_tokens
 * exceeds that budget outright with a 429 "Request too large ... OTPM: Limit 1000". The vision call therefore asks for
 * a budget that fits, which is what lets the better Arabic reader serve an image at all.
 */
export const GROQ_VISION_MAX_TOKENS = 900;
export const GROQ_TEXT_MODEL = 'openai/gpt-oss-120b';
export const ZAI_VISION_MODEL = 'glm-4.6v-flash';
export const ZAI_TEXT_MODEL = 'glm-4.7-flash';
export const WORKERS_AI_TEXT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

 type ProviderCall = (env: Env, messages: ProviderMessage[], options: ProviderOptions) => Promise<string>;

/** Providers that can stream: the two paid ones, then the free text tiers that keep a lesson moving when they are spent. */
export type StreamProvider = 'xkiro' | 'inception' | 'groq' | 'zai';

const INCEPTION_URL = 'https://api.inceptionlabs.ai/v1/chat/completions';
const XKIRO_URL = 'https://api.xkiro.com/v1/chat/completions';
const CEREBRAS_URL = 'https://api.cerebras.ai/v1/chat/completions';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const ZAI_URL = 'https://api.z.ai/api/paas/v4/chat/completions';

function timeoutFor(ms: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, dispose: () => clearTimeout(timer) };
}

function isMultimodal(messages: ProviderMessage[]) {
  return messages.some(message => Array.isArray(message.content));
}

function contentText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(contentText).join('');
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return contentText(record.text ?? record.content ?? record.output ?? record.result);
  }
  return '';
}

function extractText(payload: any): string {
  const choice = payload?.choices?.[0];
  if (choice) return contentText(choice.message?.content ?? choice.text);
  return '';
}

/** A provider answering with a status, kept so the chain can tell "spent quota" (429) from "broken request". */
class ProviderError extends Error {
  status?: number;
  retryAfterMs?: number;
  /** The provider's own error text, kept so the admin card can say why it refused, not just that it did. */
  body?: string;
  constructor(message: string, status?: number, retryAfterMs?: number, body?: string) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.body = body;
  }
}

/** Providers that rate-limit send `retry-after`; it is the only honest source for how long to stay away. */
function retryAfterMs(response: Response): number | undefined {
  const header = response.headers?.get?.('retry-after');
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1_000, 15 * 60_000);
  const at = Date.parse(header);
  if (Number.isFinite(at)) return Math.min(Math.max(at - Date.now(), 0), 15 * 60_000);
  return undefined;
}

async function requestJson(url: string, init: RequestInit, provider: string, model: string, timeoutMs: number): Promise<string> {
  const timeout = timeoutFor(timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: timeout.signal });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new ProviderError(`${provider} ${model} failed (${response.status})`, response.status, retryAfterMs(response), body);
    }
    const payload: any = await response.json();
    const text = extractText(payload);
    if (!text.trim()) {
      const finish = payload?.choices?.[0]?.finish_reason;
      const used = payload?.usage?.completion_tokens;
      const msg = payload?.choices?.[0]?.message;
      const shape = msg && typeof msg === 'object'
        ? Object.entries(msg).map(([k, v]) => `${k}:${typeof v === 'string' ? `str${v.length}` : Array.isArray(v) ? `arr${v.length}` : v === null ? 'null' : typeof v}`).join(',')
        : 'no-message';
      throw new Error(`${provider} ${model} returned an empty response${finish || used ? ` (finish: ${finish ?? 'n/a'}, completion tokens: ${used ?? 'n/a'}, message: ${shape})` : ''}`);
    }
    return text.trim();
  } finally {
    timeout.dispose();
  }
}

async function callInception(env: Env, messages: ProviderMessage[], options: ProviderOptions) {
  if (!env.INCEPTION_API_KEY || isMultimodal(messages)) throw new Error('Inception is unavailable for this request');
  return requestJson(INCEPTION_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.INCEPTION_API_KEY}` },
    body: JSON.stringify({
      model: INCEPTION_MODEL,
      messages,
      reasoning_effort: options.noReasoning ? 'instant' : options.reasoning_effort || THINKING_REASONING_EFFORT,
      max_completion_tokens: options.max_tokens || 12_000,
      temperature: options.temperature ?? 0.7,
      ...(options.response_format ? { response_format: options.response_format } : {}),
    }),
  }, 'inception', INCEPTION_MODEL, options.timeoutMs || 45_000);
}

async function callXkiro(env: Env, messages: ProviderMessage[], options: ProviderOptions) {
  if (!env.XKIRO_API_KEY) throw new Error('xKiro is unavailable for this request');
  // On text-only requests keep hidden reasoning small so it cannot use up the whole token budget.
  if (!isMultimodal(messages) && !options.noReasoning) options = { ...options, reasoning_effort: 'low' };
  return requestJson(XKIRO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.XKIRO_API_KEY}` },
    body: JSON.stringify({
      model: XKIRO_VISION_MODEL,
      messages,
      reasoning_effort: options.noReasoning ? 'none' : options.reasoning_effort || THINKING_REASONING_EFFORT,
      include_reasoning: !options.noReasoning,
      max_tokens: options.max_tokens || 12_000,
      ...(options.temperature != null ? { temperature: options.temperature } : {}),
      ...(options.response_format ? { response_format: options.response_format } : {}),
    }),
  }, 'xkiro', XKIRO_VISION_MODEL, options.timeoutMs || 90_000);
}

export async function generateCerebrasText(env: Env, messages: ProviderMessage[], options: ProviderOptions = {}): Promise<{ text: string; provider: string; model: string }> {
  const text = await callCerebrasText(env, messages, { ...options, noReasoning: false, reasoning_effort: options.reasoning_effort || 'low' });
  return { text, provider: 'cerebras', model: 'gpt-oss-120b' };
}

async function callCerebrasText(env: Env, messages: ProviderMessage[], options: ProviderOptions): Promise<string> {
  if (!env.CEREBRAS_API_KEY) throw new Error('Cerebras is unavailable for this request');
  return requestJson(CEREBRAS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.CEREBRAS_API_KEY}` },
    body: JSON.stringify({
      model: 'gpt-oss-120b',
      messages,
      max_completion_tokens: options.max_tokens || 4_096,
      reasoning_effort: options.reasoning_effort || 'low',
      ...(options.temperature != null ? { temperature: options.temperature } : {}),
      ...(options.response_format ? { response_format: options.response_format } : {}),
    }),
  }, 'cerebras', 'gpt-oss-120b', options.timeoutMs || 60_000);
}

export const WORKERS_AI_VISION_MODEL = '@cf/meta/llama-3.2-11b-vision-instruct';

/**
 * The vision fallback. A rate limit on the primary reader used to end the turn, because the vision chain had exactly
 * one entry: a 429 is a provider answering, not a broken request, so it has to fall through like any other failure.
 * Workers AI needs no key of its own; the binding is the credential.
 */
async function callWorkersAiVision(env: Env, messages: ProviderMessage[], options: ProviderOptions) {
  const ai = env.AI;
  if (!ai) throw new Error('Workers AI is unavailable for this request');
  let image = '';
  let prompt = '';
  for (const message of messages) {
    if (!Array.isArray(message.content)) { if (typeof message.content === 'string') prompt += `${message.content}\n`; continue; }
    for (const part of message.content as Array<Record<string, any>>) {
      if (part?.type === 'text' && typeof part.text === 'string') prompt += `${part.text}\n`;
      const url = part?.image_url?.url;
      if (!image && typeof url === 'string' && url.startsWith('data:')) image = url;
    }
  }
  if (!image) throw new Error('Workers AI got no image to read');
  const bytes = Uint8Array.from(atob(image.slice(image.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const out = await ai.run(WORKERS_AI_VISION_MODEL, { image: [...bytes], prompt: prompt.trim().slice(0, 8_000) || 'صف الصورة.', max_tokens: options.max_tokens || 3_000 }) as any;
  const text = typeof out === 'string' ? out : (out?.response || out?.description || '');
  if (!String(text).trim()) throw new Error('Workers AI returned an empty response');
  return String(text);
}

/**
 * Groq (free plan, no card). OpenAI-compatible, so it takes the message shape this file already builds, including the
 * data-URL images the OCR path sends. Its vision model caps a request at three images and bills each one as ~2k tokens,
 * and its per-minute token budget is small, so it is a reader for a page or a photo rather than a whole-lesson writer.
 */
async function callGroq(env: Env, messages: ProviderMessage[], options: ProviderOptions, model: string) {
  if (!env.GROQ_API_KEY) throw new Error('Groq is unavailable for this request');
  const maxTokens = model === GROQ_VISION_MODEL
    ? Math.min(options.max_tokens || GROQ_VISION_MAX_TOKENS, GROQ_VISION_MAX_TOKENS)
    : (options.max_tokens || 8_000);
  return requestJson(GROQ_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model,
      messages,
      max_completion_tokens: maxTokens,
      ...(options.temperature != null ? { temperature: options.temperature } : {}),
      ...(options.response_format ? { response_format: options.response_format } : {}),
    }),
  }, 'groq', model, options.timeoutMs || 60_000);
}

/**
 * Cerebras (free trial credit, then pay as you go). It is the vision reader that measured best here: it read a
 * rendered Arabic page in 528ms and a degraded one in 606ms, and it takes the same data-URL image shape this file
 * already builds. Its output budget is capped because the free tier meters tokens per minute.
 */
export async function callCerebrasVision(env: Env, messages: ProviderMessage[], options: ProviderOptions) {
  if (!env.CEREBRAS_API_KEY) throw new Error('Cerebras is unavailable for this request');
  return requestJson(CEREBRAS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.CEREBRAS_API_KEY}` },
    body: JSON.stringify({
      model: CEREBRAS_VISION_MODEL,
      messages,
      max_completion_tokens: options.max_tokens || 1_200,
      ...(options.temperature != null ? { temperature: options.temperature } : {}),
      ...(options.response_format ? { response_format: options.response_format } : {}),
    }),
  }, 'cerebras', CEREBRAS_VISION_MODEL, options.timeoutMs || 45_000);
}

function callGroqVision(env: Env, messages: ProviderMessage[], options: ProviderOptions) {
  return callGroq(env, messages, options, GROQ_VISION_MODEL);
}

function callGroqText(env: Env, messages: ProviderMessage[], options: ProviderOptions) {
  return callGroq(env, messages, options, GROQ_TEXT_MODEL);
}

/**
 * Z.AI (GLM Flash). Both the vision and the text Flash models are priced at zero on their pricing page, so this is the
 * provider that keeps answering when every metered quota is spent. Same request shape as Groq, different base URL.
 */
async function callZai(env: Env, messages: ProviderMessage[], options: ProviderOptions, model: string) {
  if (!env.ZAI_API_KEY) throw new Error('Z.AI is unavailable for this request');
  return requestJson(ZAI_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.ZAI_API_KEY}` },
    body: JSON.stringify({
      model,
      messages,
      max_tokens: options.max_tokens || 8_000,
      ...(options.temperature != null ? { temperature: options.temperature } : {}),
      ...(options.response_format ? { response_format: options.response_format } : {}),
    }),
  }, 'zai', model, options.timeoutMs || 60_000);
}

function callZaiVision(env: Env, messages: ProviderMessage[], options: ProviderOptions) {
  return callZai(env, messages, options, ZAI_VISION_MODEL);
}

function callZaiText(env: Env, messages: ProviderMessage[], options: ProviderOptions) {
  return callZai(env, messages, options, ZAI_TEXT_MODEL);
}

/** Last resort for text: Workers AI needs no key at all, so a text feature still answers when every keyed provider is
 * spent. It shares the account's 10,000 free neurons a day with image generation, so it is the last entry, never first. */
async function callWorkersAiText(env: Env, messages: ProviderMessage[], options: ProviderOptions) {
  const ai = env.AI;
  if (!ai) throw new Error('Workers AI is unavailable for this request');
  const prompt = messages
    .map((message) => `${message.role}: ${contentText(message.content)}`.trim())
    .join('\n\n');
  const out = await ai.run(WORKERS_AI_TEXT_MODEL, {
    messages: [{ role: 'user', content: prompt }],
    max_tokens: options.max_tokens || 8_000,
  }) as any;
  const text = typeof out === 'string' ? out : (out?.response || '');
  if (!String(text).trim()) throw new Error('Workers AI returned an empty response');
  return String(text);
}

const RATE_LIMIT_COOLDOWN_MS = 60_000;
const KEY_REJECTED_COOLDOWN_MS = 10 * 60_000;

/**
 * Per-provider cooldown. A spent quota is not a broken request: once a provider answers 429 (or rejects its key) the
 * chain stops sending it work for a while, so the next request goes straight to a provider that can answer instead of
 * paying a timeout first. Workers isolates are short-lived, so this is a fast local memory of "that one just said no",
 * not a global health registry; the cost of forgetting it is one wasted attempt.
 */
const providerCooldowns = new Map<string, number>();

/** Test hook: the cooldown outlives a single request, so a test starts from a clean slate. */
export function resetProviderHealth() {
  providerCooldowns.clear();
}

/** Which providers are cooling down and until when (epoch ms). Empty means every provider is available. */
export function providerHealth(): Record<string, number> {
  const now = Date.now();
  const health: Record<string, number> = {};
  for (const [provider, until] of providerCooldowns) if (until > now) health[provider] = until;
  return health;
}

function isCoolingDown(provider: string) {
  const until = providerCooldowns.get(provider);
  if (!until) return false;
  if (until > Date.now()) return true;
  providerCooldowns.delete(provider);
  return false;
}

/** 429 and a rejected key are worth remembering; a 5xx or an empty completion is usually a moment, so it is not. */
function noteProviderFailure(provider: string, error: unknown) {
  const status = error instanceof ProviderError ? error.status : undefined;
  const message = error instanceof Error ? error.message : String(error);
  const rateLimited = status === 429 || /429|rate limit|quota|too many requests/i.test(message);
  const rejected = status === 401 || status === 402 || status === 403
    || /401|402|403|unauthori[sz]ed|invalid api key/i.test(message);
  if (!rateLimited && !rejected) return;
  const wait = rejected
    ? KEY_REJECTED_COOLDOWN_MS
    : (error instanceof ProviderError && error.retryAfterMs) || RATE_LIMIT_COOLDOWN_MS;
  if (providerCooldowns.size > 32) providerCooldowns.clear();
  providerCooldowns.set(provider, Date.now() + wait);
  console.warn(`${provider} cooling down for ${Math.round(wait / 1_000)}s`, message);
}

function noteProviderSuccess(provider: string) {
  providerCooldowns.delete(provider);
}

/** Which providers this deployment can actually reach: a provider with no key is skipped, not reported as a failure. */
function hasCredentials(env: Env, provider: string) {
  switch (provider) {
    case 'xkiro': return Boolean(env.XKIRO_API_KEY);
    case 'inception': return Boolean(env.INCEPTION_API_KEY);
    case 'workers-ai': return Boolean(env.AI);
    case 'workers-ai-text': return Boolean(env.AI);
    case 'cerebras': return Boolean(env.CEREBRAS_API_KEY);
    case 'groq': return Boolean(env.GROQ_API_KEY);
    case 'zai': return Boolean(env.ZAI_API_KEY);
    default: return false;
  }
}

/** Every provider the chain asked, and what each of them said. A request-level failure row uses this to name them. */
export class ProviderChainError extends Error {
  constructor(readonly failures: Array<{ provider: string; model: string; message: string }>) {
    super(failures.map(failure => failure.message).join(' | then | '));
    this.name = 'ProviderChainError';
  }
}

export function lowerReasoning(options: ProviderOptions): ProviderOptions {
  if (options.noReasoning) return options;
  const current = options.reasoning_effort || THINKING_REASONING_EFFORT;
  return { ...options, reasoning_effort: current === 'high' ? 'medium' : 'low' };
}

export async function generateWithProviderChain(env: Env, messages: ProviderMessage[], options: ProviderOptions = {}): Promise<{ text: string; provider: string; model: string }> {
  const multimodal = isMultimodal(messages);
  const attempts: Array<[ProviderCall, string, string]> = multimodal
    ? [
        [callXkiro, 'xkiro', XKIRO_VISION_MODEL],
        // A 429 from the primary reader must not end the turn: this is the fallback that exists for it.
        ...(env.AI ? [[callWorkersAiVision, 'workers-ai', WORKERS_AI_VISION_MODEL] as [ProviderCall, string, string]] : []),
      ]
    : options.preferInception
      ? [[callInception, 'inception', INCEPTION_MODEL], [callXkiro, 'xkiro', XKIRO_VISION_MODEL]]
      : [[callXkiro, 'xkiro', XKIRO_VISION_MODEL], [callInception, 'inception', INCEPTION_MODEL]];
  // Free tiers sit behind the paid chain: they answer when a quota is spent, and a deployment with no free key behaves
  // exactly as it did before they existed. Text ends on Workers AI, which needs no key at all.
  if (multimodal) {
    // The free readers go ahead of Workers AI: both read Arabic better than the 11B model, and Workers AI's neurons are
    // a 10,000-a-day budget shared with image generation, so it should be the last thing asked, not the second.
    attempts.splice(1, 0, [callCerebrasVision, 'cerebras', CEREBRAS_VISION_MODEL], [callGroqVision, 'groq', GROQ_VISION_MODEL], [callZaiVision, 'zai', ZAI_VISION_MODEL]);
  }
  else attempts.push(
    [callGroqText, 'groq', GROQ_TEXT_MODEL],
    [callZaiText, 'zai', ZAI_TEXT_MODEL],
    [callWorkersAiText, 'workers-ai-text', WORKERS_AI_TEXT_MODEL],
  );
  // Free first for housekeeping work. The order only changes, never the set: a deployment without free keys
  // behaves exactly as it did before.
  if (options.preferFree) {
    const freeOrder = ['groq', 'zai', 'workers-ai-text', 'xkiro', 'inception'];
    const rank = (provider: string) => {
      const index = freeOrder.indexOf(provider);
      return index < 0 ? freeOrder.length : index;
    };
    attempts.sort((left, right) => rank(left[1]) - rank(right[1]));
  }
  // Skip providers that have no key, so a missing one is not reported as a failure.
  const configured = attempts.filter(([, provider]) => hasCredentials(env, provider));
  // Shared health, not isolate memory: a provider the probe has parked is skipped without being called at all.
  const sharedHealth = await readProviderHealth(env);
  const isParked = (provider: string) => sharedHealth?.[provider]?.status === 'parked';
  // Skip a provider that just answered 429 or rejected its key; if that would leave nothing, ignore the cooldown
  // rather than fail the turn on a guess about the future.
  const warm = configured.filter(([, provider]) => !isCoolingDown(provider) && !isParked(provider));
  const usable = warm.length ? warm : configured;
  if (!usable.length) throw new Error('No AI provider is configured');
  let lastError: unknown;
  const failures: string[] = [];
  const failureDetails: Array<{ provider: string; model: string; message: string }> = [];
  for (const [call, provider, model] of usable) {
    let attemptOptions = options;
    const attemptStart = Date.now();
    // An empty completion is usually transient (Inception) or the whole token
    // budget spent on hidden reasoning (xKiro finish: length). Retry the same
    // provider once with less reasoning before giving up on it.
    for (let tryNumber = 0; tryNumber < 2; tryNumber++) {
      try {
        const text = await call(env, messages, attemptOptions);
        options.validateResponse?.(text, provider, model);
        noteProviderSuccess(provider);
        recordAiAttempt(env, { provider, model, status: 'success', latencyMs: Date.now() - attemptStart });
        reportProviderOutcome(env, provider, { ok: true, latencyMs: Date.now() - attemptStart });
        return { text, provider, model };
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`${provider} failed`, error);
        if (tryNumber === 0 && /returned an empty response/.test(message) && !/finish: length/.test(message)) {
          attemptOptions = lowerReasoning(options);
          continue;
        }
        failures.push(message);
        failureDetails.push({ provider, model, message });
        noteProviderFailure(provider, error);
        recordAiAttempt(env, { provider, model, status: 'error', latencyMs: Date.now() - attemptStart, error });
        reportProviderOutcome(env, provider, {
          ok: false,
          latencyMs: Date.now() - attemptStart,
          error: error instanceof ProviderError
            ? { status: error.status ?? null, message: error.body || error.message, retryAfterMs: error.retryAfterMs }
            : { status: null, message: error instanceof Error ? error.message : String(error) },
        });
        break;
      }
    }
  }
  // With a fallback chain, say what every provider did so a failure is diagnosable.
  if (failureDetails.length) throw new ProviderChainError(failureDetails);
  throw lastError instanceof Error ? lastError : new Error('Configured AI provider failed');
}

/**
 * Streams a text completion from one provider (OpenAI-style server-sent events) and hands each text delta to onDelta.
 * Used for long structured output (whiteboard lessons) so the app can show the first part before the model finishes.
 * Returns the provider/model that served it. Throws when the provider is missing, answers an error, or sends no text.
 */
export async function streamProviderText(
  env: Env,
  messages: ProviderMessage[],
  options: ProviderOptions,
  onDelta: (text: string) => void,
  provider: StreamProvider = 'xkiro',
): Promise<{ provider: string; model: string }> {
  const isX = provider === 'xkiro';
  const key = provider === 'xkiro' ? env.XKIRO_API_KEY
    : provider === 'inception' ? env.INCEPTION_API_KEY
    : provider === 'groq' ? env.GROQ_API_KEY
    : env.ZAI_API_KEY;
  const model = provider === 'xkiro' ? XKIRO_VISION_MODEL
    : provider === 'inception' ? INCEPTION_MODEL
    : provider === 'groq' ? GROQ_TEXT_MODEL
    : ZAI_TEXT_MODEL;
  const url = provider === 'xkiro' ? XKIRO_URL
    : provider === 'inception' ? INCEPTION_URL
    : provider === 'groq' ? GROQ_URL
    : ZAI_URL;
  if (!key) throw new Error(`${provider} is unavailable for this request`);
  const timeout = timeoutFor(options.timeoutMs || 120_000);
  const attemptStart = Date.now();
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify(isX
        ? { model, messages, stream: true, reasoning_effort: options.noReasoning ? 'none' : options.reasoning_effort || 'low', include_reasoning: false, max_tokens: options.max_tokens || 12_000, ...(options.temperature != null ? { temperature: options.temperature } : {}) }
        : provider === 'inception'
          ? { model, messages, stream: true, reasoning_effort: options.noReasoning ? 'instant' : options.reasoning_effort || THINKING_REASONING_EFFORT, max_completion_tokens: options.max_tokens || 12_000, temperature: options.temperature ?? 0.7 }
          // Groq and Z.AI both stream OpenAI-style events, so the reader below is unchanged for them.
          : provider === 'groq'
            ? { model, messages, stream: true, max_completion_tokens: options.max_tokens || 12_000, ...(options.temperature != null ? { temperature: options.temperature } : {}) }
            : { model, messages, stream: true, max_tokens: options.max_tokens || 12_000, ...(options.temperature != null ? { temperature: options.temperature } : {}) }),
      signal: timeout.signal,
    });
    if (!response.ok || !response.body) throw new ProviderError(`${provider} ${model} stream failed (${response.status})`, response.status, retryAfterMs(response));
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = '';
    let total = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, nl).trim();
        pending = pending.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        try {
          const delta = contentText(JSON.parse(data)?.choices?.[0]?.delta?.content);
          if (delta) { total += delta.length; onDelta(delta); }
        } catch { /* keep-alive or partial line */ }
      }
    }
    if (!total) throw new Error(`${provider} ${model} stream returned an empty response`);
    noteProviderSuccess(provider);
    recordAiAttempt(env, { provider, model, status: 'success', latencyMs: Date.now() - attemptStart });
    reportProviderOutcome(env, provider, { ok: true, latencyMs: Date.now() - attemptStart });
    return { provider, model };
  } catch (error) {
    noteProviderFailure(provider, error);
    recordAiAttempt(env, { provider, model, status: 'error', latencyMs: Date.now() - attemptStart, error });
    reportProviderOutcome(env, provider, {
      ok: false,
      latencyMs: Date.now() - attemptStart,
      error: error instanceof ProviderError
        ? { status: error.status ?? null, message: error.body || error.message, retryAfterMs: error.retryAfterMs }
        : { status: null, message: error instanceof Error ? error.message : String(error) },
    });
    throw error;
  } finally {
    timeout.dispose();
  }
}
