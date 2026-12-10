import { json, isAuthenticated, type RouteContext, type RouteResult } from '../routes';
import { classifyQuizById, loadQuizForClassification } from '../quizClassification';

/**
 * The fast path for classification: the creator asks for their own freshly
 * created quiz to be filed now. The scheduled sweep is what makes this
 * unskippable; this route only removes the wait.
 */
export async function handleQuizClassifyRoutes(context: RouteContext): Promise<RouteResult> {
  const path = new URL(context.request.url).pathname;
  if (path !== '/api/ai/classify-quiz') return null;
  if (context.request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, context.headers);
  if (!isAuthenticated(context.userId)) return json({ error: 'Authentication required' }, 401, context.headers);

  let body: any = null;
  try {
    body = await context.request.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, 400, context.headers);
  }
  const quizId = String(body?.quizId ?? '').trim().slice(0, 80);
  if (!quizId) return json({ error: 'quizId is required' }, 400, context.headers);

  const row = await loadQuizForClassification(context.env, quizId, context.userId);
  if (!row) return json({ error: 'Quiz not found' }, 404, context.headers);

  const result = await classifyQuizById(context.env, row);
  return json(result, 200, context.headers);
}
