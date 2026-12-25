import type { Instrumentation } from 'next';
import { registerOTel } from '@vercel/otel';
import { logError } from '@/lib/log';

/** Lets the hosting service show how long each step of a request took. */
export function register() {
  registerOTel({ serviceName: process.env.VERCEL_PROJECT_NAME || 'flowmanic' });
}

/** Errors no page or route caught. The address is logged without what follows the question mark, which can hold private details. */
export const onRequestError: Instrumentation.onRequestError = (err, request, context) => {
  logError('server', 'a request failed', err, {
    path: request.path.split('?')[0],
    method: request.method,
    route: context.routePath,
    digest: (err as { digest?: string } | null)?.digest,
  });
};
