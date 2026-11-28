/**
 * Slug of the deployed dispatch edge function (the last segment of its
 * /functions/v1/<slug> URL). The Supabase dashboard editor can auto-name a new
 * function (e.g. "smart-function"), so this can be overridden at build time
 * with VITE_PUSH_DISPATCH_FUNCTION without touching code.
 */
export const PUSH_DISPATCH_FUNCTION_SLUG: string =
  ((import.meta as any).env?.VITE_PUSH_DISPATCH_FUNCTION as string | undefined)?.trim() || 'dispatch-notification-push';
