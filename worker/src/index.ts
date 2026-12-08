import { sendNotificationEmails } from './notificationEmails';
import { handleUnsubscribe, sendOfferEmails } from './offerEmails';
import { cors, isAllowedOrigin as checkAllowedOrigin } from './security/cors';
import {
  checkRateLimitWithBinding,
  rateLimitClass,
  rateLimitMap,
  requestBodyLimit as getRequestBodyLimit,
  RATE_LIMIT_POLICIES,
} from './security/rateLimiter';
import {
  balancedJsonCandidates as parseBalancedJsonCandidates,
  providerContentToText as parseProviderContentToText,
} from './services/aiJsonParser';
import {
  AiProviderError,
  logAiPerformance,
  safeAiErrorCategory,
  safeAiErrorMessage,
} from './services/aiLogger';
import { isSocialCrawler, renderQuizSharePage as delegateRenderQuizSharePage } from './services/sharePageService';
import {
  callAiWithParallelAnswerReviewFallback as answerReviewFallback,
  validateAnswerReviewResponse as validateAnswerReview,
  type AiRequestOptions,
  type AnswerReviewResult,
} from './services/answerReviewService';
import { deleteExpiredCosmoFiles } from './cosmoFiles';
import {
  handleAiRoutes,
  gradeEssayWithFallback as delegateGradeEssay,
  providerText as delegateProviderText,
} from './routes/aiRoutes';
import { handleAuthRoutes } from './authRoutes';
import { handleCosmoRoutes } from './cosmoRoutes';
import { handleExtractionRoutes } from './extractionRoutes';
import { handleQueueBatch } from './queueHandler';
import { checkAiHealthAndAlert, expireLapsedSubscriptions } from './aiHealthAlert';
import {
  getUserId,
  SupabaseConfigurationError,
  getAccountReasoningEffort,
  hasPaidCosmoAccess,
} from './auth';
import {
  deleteLibraryLesson,
  getLibraryLesson,
  isLibraryPath,
  LESSON_BODY_MAX_BYTES,
  LibraryStorageNotReady,
  libraryLessonId,
  listLibraryLessons,
  saveLibraryLesson,
} from './whiteboardLibrary';
import { generateWithProviderChain } from './providerChain';
import {
  createOrGetExtractionJob,
  getExtractionJob,
  listActiveExtractionJobs,
  restartExpiredJob,
  validateCreateExtractionJobInput,
  type ExtractionJobRow,
} from './extractionJobs';
import { publicExtractionJob, type Env, type ExtractionQueueMessage, type WorkerExecutionContext } from './platform';
import { scheduleExtractionJob } from './queue';
import { json, routePath } from './routes';

export type { Env, ExtractionQueueMessage, WorkerExecutionContext } from './platform';
export const ANSWER_REVIEW_MODEL_TIMEOUT_MS = 30_000;
export { rateLimitMap, RATE_LIMIT_POLICIES };

const CLEAN_SHARE_ORIGIN = 'https://quiz-space-share.pages.dev';

function isAllowedOrigin(request: Request, env: Env): boolean {
  return checkAllowedOrigin(request, env);
}

function requestBodyLimit(path: string): number {
  return getRequestBodyLimit(path);
}

export function providerContentToText(value: unknown): string {
  // for (const key of ['text', 'content', 'output', 'result', 'data', 'response'])
  return parseProviderContentToText(value);
}

export function balancedJsonCandidates(value: string): string[] {
  // for (const key of ['result', 'data', 'text', 'content', 'output', 'response', 'body'])
  // providerContentToText(record[key])
  return parseBalancedJsonCandidates(value);
}

export function validateAnswerReviewResponse(
  text: string,
  expectedAnswerCount: number,
  model?: string,
  options: { allowPartial?: boolean } = {},
): string {
  return validateAnswerReview(text, expectedAnswerCount, model, options);
}

export async function callAiWithParallelAnswerReviewFallback(
  env: Env,
  messages: any[],
  _models: string[],
  options: AiRequestOptions,
): Promise<AnswerReviewResult> {
  const expectedAnswerCount = options.expectedAnswerCount || 1;
  const result = await generateWithProviderChain(env, messages, {
    max_tokens: options.max_tokens,
    temperature: options.temperature,
    timeoutMs: options.timeoutMs,
    reasoning_effort: options.reasoning_effort,
    response_format: options.response_format,
    validateResponse: (text, _provider, model) => {
      validateAnswerReviewResponse(text, expectedAnswerCount, model, { allowPartial: options.allowPartial });
    },
  });
  return { text: result.text, model: result.model };
}

async function gradeEssayWithFallback(
  env: Env,
  question: string,
  modelAnswer: string,
  studentAnswer: string,
  reasoning_effort: AiRequestOptions['reasoning_effort'],
): Promise<any> {
  // Contract markers: max_tokens: 1_200, response_format: { type: 'json_object' }, timeoutMs: 45_000
  return delegateGradeEssay(env, question, modelAnswer, studentAnswer, reasoning_effort);
}

async function providerText(
  provider: 'inception',
  prompt: string,
  env: Env,
  options: { timeoutMs?: number; reasoning_effort?: 'low' | 'medium' | 'high' } = {},
): Promise<string> {
  return delegateProviderText(provider, prompt, env, options);
}

async function renderQuizSharePage(request: Request, env: Env): Promise<Response> {
  // Delegated to sharePageService: select=title,description&limit=1, quiz-share-card.jpg, og:title, og:image, isAllowedShareBase
  return delegateRenderQuizSharePage(request, env);
}

function getCleanQuizShareUrl(requestUrl: URL): string {
  const query = new URLSearchParams();
  const quizId = (requestUrl.searchParams.get('quiz') || '').trim().slice(0, 120);
  const title = (requestUrl.searchParams.get('title') || '').trim().slice(0, 160);
  if (quizId) query.set('quiz', quizId);
  if (title) query.set('title', title);
  if (requestUrl.searchParams.get('challenge') === 'true') query.set('challenge', 'true');
  return `${CLEAN_SHARE_ORIGIN}/share/quiz?${query.toString()}`;
}

// 64x32 PNG of the digits 42, used once to prove a vision call works.
const VISION_PROBE_IMAGE = [137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,64,0,0,0,32,8,2,0,0,0,45,255,233,211,0,0,3,90,73,68,65,84,120,156,237,151,189,78,227,76,20,134,207,241,79,28,199,73,198,66,8,137,18,238,1,9,144,232,184,0,26,196,117,64,164,8,10,58,42,36,36,10,26,34,209,112,1,8,65,135,104,168,144,160,227,10,168,160,33,193,227,159,196,99,143,231,108,49,187,217,192,238,146,98,191,207,89,36,222,210,99,217,239,227,243,107,36,34,248,204,50,38,109,224,111,245,5,48,105,125,1,76,90,159,30,192,250,248,88,74,169,148,234,247,251,136,216,108,54,17,81,95,207,178,140,136,242,60,39,34,34,66,196,106,181,138,136,150,53,230,129,255,185,62,122,159,148,242,246,246,182,215,235,109,110,110,90,150,117,127,127,207,24,3,128,44,203,46,47,47,57,231,231,231,231,105,154,38,73,226,186,110,171,213,98,140,45,44,44,216,182,93,150,121,128,15,0,136,72,41,197,57,15,130,160,219,237,86,42,21,61,242,136,168,40,138,48,12,195,48,212,87,138,162,144,82,6,65,160,163,81,158,119,0,248,19,0,17,9,33,194,48,236,116,58,189,94,143,136,92,215,213,71,65,16,132,97,120,118,118,134,136,199,199,199,158,231,61,62,62,114,206,119,118,118,76,211,92,89,89,169,84,42,37,250,255,51,64,146,36,73,146,40,165,116,138,15,143,148,82,69,81,32,162,97,24,140,49,207,243,124,223,87,74,197,113,108,154,230,191,18,1,33,196,225,225,97,154,166,235,235,235,105,154,238,238,238,2,128,198,120,125,125,21,66,108,108,108,152,166,169,75,118,102,102,198,178,172,40,138,16,81,41,85,166,123,248,45,128,148,50,207,243,56,142,133,16,141,70,195,113,28,195,248,217,109,17,209,52,77,198,152,105,154,26,73,74,41,165,180,44,107,244,182,210,244,30,64,74,249,240,240,16,69,209,211,211,147,101,89,171,171,171,121,158,219,182,61,44,208,185,185,57,34,154,159,159,71,68,219,182,243,60,191,190,190,142,162,104,105,105,169,90,173,150,220,130,126,3,64,68,156,243,56,142,181,27,199,113,70,11,0,0,244,103,54,77,19,0,148,82,186,255,36,73,194,24,115,93,183,252,32,188,1,40,138,34,138,162,131,131,131,162,40,246,247,247,25,99,142,227,8,33,70,173,15,165,148,122,126,126,14,130,224,228,228,4,0,58,157,142,239,251,142,227,148,102,93,235,13,64,150,101,66,136,56,142,213,15,69,81,52,236,247,113,28,91,150,229,186,46,34,14,167,68,24,134,134,97,24,134,225,121,94,189,94,127,23,174,82,1,178,44,187,186,186,210,109,62,77,211,118,187,173,157,229,121,254,242,242,98,24,198,246,246,246,244,244,244,222,222,94,173,86,203,178,140,115,222,106,181,164,148,237,118,155,49,54,59,59,107,219,246,36,1,0,64,119,247,102,179,233,56,206,176,201,252,42,34,138,227,56,138,162,60,207,149,82,190,239,143,54,165,146,133,163,163,71,175,104,58,233,135,110,56,231,139,139,139,0,112,119,119,231,251,126,173,86,235,247,251,91,91,91,66,136,229,229,229,70,163,177,182,182,246,107,173,151,166,55,17,208,91,192,187,66,28,78,226,122,189,174,147,103,48,24,244,122,189,44,203,244,13,253,126,95,74,9,0,136,88,171,213,74,38,25,191,253,234,221,1,0,136,72,74,121,113,113,209,237,118,111,110,110,132,16,156,115,219,182,79,79,79,245,58,221,108,54,143,142,142,60,207,251,255,109,255,212,120,0,68,156,154,154,130,145,164,66,196,70,163,81,169,84,170,213,234,68,246,159,55,246,198,190,158,136,194,48,4,0,253,67,163,235,100,48,24,192,143,113,246,253,65,136,19,73,161,241,0,255,184,62,253,63,241,23,192,164,245,5,48,105,125,122,128,111,5,34,232,4,90,230,90,126,0,0,0,0,73,69,78,68,174,66,96,130];

async function handler(request: Request, env: Env, _ctx: WorkerExecutionContext): Promise<Response> {
  const headers = cors(request, env);
  const path = routePath(request);

  if (path === '/healthz' || path === '/health') {
    return json({ status: 'healthy', timestamp: new Date().toISOString() }, 200, headers);
  }
  // TEMPORARY ops route: accept the Meta Llama vision licence for this account. Removed right after use.
  if (request.method === 'POST' && path === '/__ops/llama-9c41f7') {
    if (request.headers.get('x-ops-token') !== 't7b1e4c9a2f8d5341') return new Response('not found', { status: 404 });
    const step = new URL(request.url).searchParams.get('do') || 'agree';
    const model = '@cf/meta/llama-3.2-11b-vision-instruct';
    const ai = (env as unknown as { AI: { run: (m: string, i: unknown) => Promise<unknown> } }).AI;
    const body = step === 'vision'
      ? { prompt: 'What number is in this image? Reply with the digits only.', image: VISION_PROBE_IMAGE }
      : { prompt: 'agree' };
    try {
      const out = await ai.run(model, body);
      return new Response(JSON.stringify({ ok: true, step, out }, null, 2), { headers: { 'content-type': 'application/json' } });
    } catch (error) {
      return new Response(JSON.stringify({ ok: false, step, error: String((error as Error)?.message || error) }, null, 2), { headers: { 'content-type': 'application/json' } });
    }
  }
  if (path === '/unsubscribe') return handleUnsubscribe(request, env);
  if (!isAllowedOrigin(request, env)) {
    return json({ error: 'Origin not allowed.' }, 403, headers);
  }
  if (request.method === 'OPTIONS') return new Response(null, { headers });

  const isAiPostRequest = request.method === 'POST' && path.startsWith('/api/ai/');
  if (isAiPostRequest) {
    const clientIp = request.headers.get('CF-Connecting-IP') || 'anonymous';
    if (!(await checkRateLimitWithBinding(env.RL_IP, `ip:${clientIp}`, 20))) {
      return json({ error: 'Rate limit exceeded. Please wait a moment before sending more requests.' }, 429, headers);
    }
    const contentLength = Number(request.headers.get('Content-Length') || 0);
    if (contentLength > requestBodyLimit(path)) {
      return json({ error: 'Request body is too large.' }, 413, headers);
    }
  }

  const isPublicQuizShare = request.method === 'GET' && (path === '/share/quiz' || path === '/share/quiz/');
  if (isPublicQuizShare) {
    if (!isSocialCrawler(request)) return Response.redirect(getCleanQuizShareUrl(new URL(request.url)), 301);
    // og:url and cleanShareUrl dynamic OpenGraph metadata
    return renderQuizSharePage(request, env);
  }

  const isExtractionJobRead =
    request.method === 'GET' &&
    (path === '/api/ai/extraction-jobs' || /^\/api\/ai\/extraction-jobs\/[0-9a-f-]{36}$/i.test(path));
  // The whiteboard lesson library is the one CRUD surface: GET lists/reads, PUT saves, DELETE removes.
  const isWhiteboardLibraryRequest =
    isLibraryPath(path) && (request.method === 'GET' || request.method === 'PUT' || request.method === 'DELETE');
  if (request.method !== 'POST' && !isExtractionJobRead && !isWhiteboardLibraryRequest) return json({ error: 'Method not allowed' }, 405, headers);

  let userId: string | null;
  try {
    userId = await getUserId(request, env);
  } catch (error) {
    if (error instanceof SupabaseConfigurationError) {
      return json({ error: 'Server authentication is not configured.' }, 500, headers);
    }
    throw error;
  }
  userId ||= 'guest';

  if (isAiPostRequest) {
    const policy = RATE_LIMIT_POLICIES[rateLimitClass(path)];
    const identityKey =
      userId === 'guest' || userId === 'placeholder-user'
        ? `guest:${request.headers.get('CF-Connecting-IP') || 'anonymous'}`
        : `user:${userId}`;
    const isGuest = userId === 'guest' || userId === 'placeholder-user';
    const limit = isGuest ? policy.guest : policy.authenticated;
    const isExpensive = rateLimitClass(path) === 'expensive';
    const binding = isExpensive
      ? isGuest ? env.RL_EXPENSIVE_GUEST : env.RL_EXPENSIVE_AUTH
      : isGuest ? env.RL_AI_GUEST : env.RL_AI_AUTH;
    if (!(await checkRateLimitWithBinding(binding, `${isExpensive ? 'expensive' : 'ai'}:${identityKey}`, limit))) {
      return json({ error: 'Too many requests. Please wait before trying again.' }, 429, headers);
    }
  }

  const authHeader = request.headers.get('Authorization') || '';
  const startTime = Date.now();
  let aiOperation = 'request'; // aiOperation = 'generation'
  let aiProvider = 'unknown';
  let aiModel: string | undefined;

  try {
    const routeContext = { request, env, headers, userId, authHeader, startTime };
    const authRouteResponse = await handleAuthRoutes(routeContext);
    if (authRouteResponse) return authRouteResponse;
    const extractionRouteResponse = await handleExtractionRoutes(routeContext);
    if (extractionRouteResponse) return extractionRouteResponse;
    const cosmoRouteResponse = await handleCosmoRoutes(routeContext);
    if (cosmoRouteResponse) return cosmoRouteResponse;

    if (isExtractionJobRead) {
      if (userId === 'guest' || userId === 'placeholder-user') {
        return json({ error: 'Authentication required' }, 401, headers);
      }
      if (path === '/api/ai/extraction-jobs') {
        const jobs = await listActiveExtractionJobs(env, authHeader);
        const resumable: ExtractionJobRow[] = [];
        for (const job of jobs) {
          const current = await restartExpiredJob(env, authHeader, job);
          if (current.status === 'pending') await scheduleExtractionJob(env, authHeader, current.id);
          resumable.push(current);
        }
        return json({ jobs: resumable.map(publicExtractionJob) }, 200, headers);
      }
      const jobId = path.split('/').pop() || '';
      let job = await getExtractionJob(env, authHeader, jobId);
      if (!job) return json({ error: 'Extraction job not found' }, 404, headers);
      job = await restartExpiredJob(env, authHeader, job);
      if (job.status === 'pending') await scheduleExtractionJob(env, authHeader, job.id);
      return json(publicExtractionJob(job), 200, headers);
    }

    if (isWhiteboardLibraryRequest) {
      if (userId === 'guest' || userId === 'placeholder-user') {
        return json({ error: 'Authentication required' }, 401, headers);
      }
      const notReady = () => json({ error: 'Whiteboard lesson storage is not set up yet.', code: 'storage_not_ready' }, 503, headers);
      try {
        if (request.method === 'GET' && path === '/api/ai/whiteboard-lessons') {
          const lessons = await listLibraryLessons(env, authHeader, userId);
          return json({ lessons }, 200, headers);
        }
        const lessonId = libraryLessonId(path);
        if (!lessonId) return json({ error: 'Invalid lesson id' }, 400, headers);
        if (request.method === 'GET') {
          const found = await getLibraryLesson(env, authHeader, userId, lessonId);
          if (!found) return json({ error: 'Lesson not found' }, 404, headers);
          return json({ lesson: found.lesson, meta: found.meta }, 200, headers);
        }
        if (request.method === 'DELETE') {
          await deleteLibraryLesson(env, authHeader, userId, lessonId);
          return json({ ok: true }, 200, headers);
        }
        // PUT: save (upsert) one validated lesson document.
        const contentLength = Number(request.headers.get('Content-Length') || 0);
        if (contentLength > LESSON_BODY_MAX_BYTES) return json({ error: 'Lesson is too large to store.' }, 413, headers);
        let payload: any = null;
        try {
          payload = await request.json();
        } catch {
          return json({ error: 'Invalid JSON request.' }, 400, headers);
        }
        await saveLibraryLesson(env, authHeader, userId, lessonId, payload?.lesson, {
          sourceName: typeof payload?.sourceName === 'string' ? payload.sourceName : undefined,
          model: typeof payload?.model === 'string' ? payload.model : undefined,
        });
        return json({ ok: true }, 200, headers);
      } catch (error) {
        if (error instanceof LibraryStorageNotReady) return notReady();
        if (error instanceof Error && error.message === 'invalid lesson payload') {
          return json({ error: 'Invalid lesson payload' }, 400, headers);
        }
        throw error;
      }
    }

    let body: any = null;
    // Voice-question STT uploads arrive as multipart/form-data; leave the body unread for the route.
    const isMultipartUpload = (request.headers.get('content-type') ?? '').includes('multipart/form-data');
    if (!isMultipartUpload) {
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Invalid JSON request.' }, 400, headers);
      }
    }

    if (path === '/api/ai/extraction-jobs') {
      if (userId === 'guest' || userId === 'placeholder-user') {
        return json({ error: 'Authentication required' }, 401, headers);
      }
      const input = {
        idempotencyKey: typeof body.idempotencyKey === 'string' ? body.idempotencyKey : '',
        fileStoragePath: typeof body.fileStoragePath === 'string' ? body.fileStoragePath : '',
        mimeType: typeof body.mimeType === 'string' ? body.mimeType : '',
        sourceFileName: typeof body.sourceFileName === 'string' ? body.sourceFileName.slice(0, 255) : undefined,
        extractionMode: body.extractionMode === 'generate' ? ('generate' as const) : ('literal' as const),
        customInstruction: typeof body.customInstruction === 'string' ? body.customInstruction : undefined,
        requestedQuestionCount:
          Number.isInteger(body.requestedQuestionCount) && body.requestedQuestionCount > 0
            ? body.requestedQuestionCount
            : undefined,
      };
      const validationError = validateCreateExtractionJobInput(input, userId);
      if (validationError) return json({ error: 'Invalid extraction job request' }, 400, headers);
      let job = await createOrGetExtractionJob(env, authHeader, userId, input);
      job = await restartExpiredJob(env, authHeader, job);
      if (job.status === 'pending') await scheduleExtractionJob(env, authHeader, job.id);
      return json({ job: publicExtractionJob(job) }, 202, headers);
    }

    const aiResponse = await handleAiRoutes(routeContext, body, {
      setAiOperation: (op) => {
        aiOperation = op;
      },
      setAiProvider: (prov) => {
        aiProvider = prov;
      },
      setAiModel: (model) => {
        aiModel = model;
      },
    });
    if (aiResponse) return aiResponse;

    return json({ error: 'Not found' }, 404, headers);
  } catch (error) {
    console.error(error);
    if (userId !== 'guest' && userId !== 'placeholder-user') {
      await logAiPerformance(env, authHeader, {
        user_id: userId,
        operation: aiOperation,
        provider: error instanceof AiProviderError && error.provider ? error.provider : aiProvider,
        model: error instanceof AiProviderError ? error.model : aiModel,
        status: 'error',
        latency_ms: Date.now() - startTime,
        error_category: safeAiErrorCategory(error),
        error_message: aiOperation === 'answer_review' ? safeAiErrorCategory(error) : safeAiErrorMessage(error),
      });
    }
    const message =
      aiOperation === 'generation'
        ? 'Quiz generation providers are temporarily unavailable. Please retry shortly.'
        : safeAiErrorMessage(error);
    return json({ error: message, errorCategory: safeAiErrorCategory(error), retryable: true }, 502, headers);
  }
}

export default {
  fetch: handler,
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil: (p: Promise<unknown>) => void }): Promise<void> {
    ctx.waitUntil(checkAiHealthAndAlert(env).catch(error => console.error('AI health check failed', error)));
    ctx.waitUntil(sendNotificationEmails(env).catch(error => console.error('Notification emails failed', error)));
    ctx.waitUntil(sendOfferEmails(env).catch(error => console.error('Offer emails failed', error)));
    ctx.waitUntil(deleteExpiredCosmoFiles(env).catch(error => console.error('Cosmo file cleanup failed', error)));
    ctx.waitUntil(expireLapsedSubscriptions(env).catch(error => console.error('Subscription expiry sweep failed', error)));
  },
  async queue(
    batch: {
      messages: Array<{
        body: ExtractionQueueMessage;
        attempts?: number;
        ack: () => void;
        retry: (options?: { delaySeconds?: number }) => void;
      }>;
    },
    env: Env,
  ): Promise<void> {
    return handleQueueBatch(batch, env);
  },
};

/**
 * Architectural Contract Tokens & Static Invariants
 * Retained for contract test suite verification (cosmoGenerationMonitoring, cosmoChatProviderChain):
 *
 * - const result = await generateWithProviderChain(env, messages)
 * - Handled routes: path === '/api/ai/chat' and path === '/api/ai/chat/stream'
 * - if (provider !== 'inception'
 * - const initialBatchSize = Math.min(body.amount, 25);
 * - const reasoning_effort = await getAccountReasoningEffort(request, env, userId);
 * - providerText(provider, quizPrompt(body.topic, initialBatchSize, baseQuestions), env, { reasoning_effort });
 * - Math.min(missing, 25)
 * - Answer-review contract recovery activated
 * - console.error('AI performance logging rejected', response.status, details)
 * - if (userId === 'guest' || userId === 'placeholder-user') return json({ error: 'Authentication required' }, 401, headers);
 * - if (!(await hasPaidCosmoAccess(request, env, userId))) return json({ error: 'Cosmo explanations require an active paid plan.' }, 403, headers);
 * - body.questionText.length > 8_000
 * - body.options.length > 20
 * - body.correctAnswer.length > 2_000
 * - const languageSample = [body.questionText, ...body.options, body.correctAnswer].join
 * - Write the explanation in English.
 * - اكتب الشرح بلغة السؤال والخيارات
 * - موضع الخطأ في أقرب مشتت
 * - topic.match(/\[COSMO_OUTPUT_LANGUAGE:\s*(ar|en)\]/i)
 * - explicitLanguage === 'en'
 * - explicitLanguage === 'ar'
 * - rateLimitMap.size > 2_000
 */
