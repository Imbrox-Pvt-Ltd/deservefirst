/**
 * Web · instrumentation.ts
 * Runs once when the server starts, before it answers anybody.
 *
 * Forwarded headers are settled here because this is the last place that sees
 * the connection. The framework keeps whatever a visitor wrote in them, and
 * uses them: to compare a page's address with ours before it runs an action.
 * Layer: web.
 */

export async function register(): Promise<void> {
  // In this form and not as an early return: it is what keeps the import out of
  // the middleware's bundle, which has no `node:http`.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { settleForwardedHeaders } = await import('./lib/forwarded-headers');
    settleForwardedHeaders();
  }
}
