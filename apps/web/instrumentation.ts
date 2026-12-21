import type { Instrumentation } from 'next';

/** Starts error reporting on the Node.js server when SENTRY_DSN is set (B11). */
export async function register() {
  const dsn = process.env.SENTRY_DSN;
  if (process.env.NEXT_RUNTIME !== 'nodejs' || !dsn) return;
  const { initSentry } = await import('./lib/sentry');
  initSentry(dsn);
}

/** Every uncaught server error. Only the route pattern is sent, never the real path, which can hold a package token. */
export const onRequestError: Instrumentation.onRequestError = async (err, _request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || !process.env.SENTRY_DSN) return;
  const { reportError } = await import('./lib/sentry');
  reportError(err, { route: context.routePath, routeType: context.routeType, router: context.routerKind });
};
