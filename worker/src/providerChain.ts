import type { Env } from './platform';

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
};

export const INCEPTION_MODEL = 'mercury-3';
export const XKIRO_VISION_MODEL = 'cohere/command-a-plus';
export const THINKING_REASONING_EFFORT = 'high' as const;

 type ProviderCall = (env: Env, messages: ProviderMessage[], options: ProviderOptions) => Promise<string>;

const INCEPTION_URL = 'https://api.inceptionlabs.ai/v1/chat/completions';
const XKIRO_URL = 'https://api.xkiro.com/v1/chat/completions';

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

async function requestJson(url: string, init: RequestInit, provider: string, model: string, timeoutMs: number): Promise<string> {
  const timeout = timeoutFor(timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: timeout.signal });
    if (!response.ok) throw new Error(`${provider} ${model} failed (${response.status})`);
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
  // Skip providers that have no key, so a missing one is not reported as a failure.
  const configured = attempts.filter(([, provider]) =>
    provider === 'xkiro' ? env.XKIRO_API_KEY : provider === 'workers-ai' ? env.AI : env.INCEPTION_API_KEY);
  if (configured.length) attempts.splice(0, attempts.length, ...configured);
  let lastError: unknown;
  const failures: string[] = [];
  for (const [call, provider, model] of attempts) {
    let attemptOptions = options;
    // An empty completion is usually transient (Inception) or the whole token
    // budget spent on hidden reasoning (xKiro finish: length). Retry the same
    // provider once with less reasoning before giving up on it.
    for (let tryNumber = 0; tryNumber < 2; tryNumber++) {
      try {
        const text = await call(env, messages, attemptOptions);
        options.validateResponse?.(text, provider, model);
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
        break;
      }
    }
  }
  // With a fallback chain, say what every provider did so a failure is diagnosable.
  if (attempts.length > 1 && failures.length > 1) throw new Error(failures.join(' | then | '));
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
  provider: 'xkiro' | 'inception' = 'xkiro',
): Promise<{ provider: string; model: string }> {
  const isX = provider === 'xkiro';
  const key = isX ? env.XKIRO_API_KEY : env.INCEPTION_API_KEY;
  const model = isX ? XKIRO_VISION_MODEL : INCEPTION_MODEL;
  if (!key) throw new Error(`${provider} is unavailable for this request`);
  const timeout = timeoutFor(options.timeoutMs || 120_000);
  try {
    const response = await fetch(isX ? XKIRO_URL : INCEPTION_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify(isX
        ? { model, messages, stream: true, reasoning_effort: options.noReasoning ? 'none' : options.reasoning_effort || 'low', include_reasoning: false, max_tokens: options.max_tokens || 12_000, ...(options.temperature != null ? { temperature: options.temperature } : {}) }
        : { model, messages, stream: true, reasoning_effort: options.noReasoning ? 'instant' : options.reasoning_effort || THINKING_REASONING_EFFORT, max_completion_tokens: options.max_tokens || 12_000, temperature: options.temperature ?? 0.7 }),
      signal: timeout.signal,
    });
    if (!response.ok || !response.body) throw new Error(`${provider} ${model} stream failed (${response.status})`);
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
    return { provider, model };
  } finally {
    timeout.dispose();
  }
}
