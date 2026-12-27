import { BrowserAuthUserSchema } from '@continuum/shared';
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api';
import { z } from 'zod';

const timestamp = z.union([z.date(), z.iso.datetime({ offset: true })]);
const summary = z.object({
  id: z.uuid(), userId: z.uuid(), createdAt: timestamp, expiresAt: timestamp,
});
const principal = z.object({ user: BrowserAuthUserSchema });
const responses = {
  '/sign-in/username': principal.extend({ redirect: z.boolean(), url: z.string().optional() }),
  '/change-password': principal,
  '/get-session': principal.extend({ session: summary }).nullable(),
  '/list-sessions': z.array(summary),
};

function hasPublicResponse(path: string): path is keyof typeof responses {
  return Object.prototype.hasOwnProperty.call(responses, path);
}

// The HTTP client uses the HttpOnly cookie. Internal adapter calls keep Better Auth's native session.
export const publicSessionResponse = createAuthMiddleware(async (ctx) => {
  if (!ctx.request || !hasPublicResponse(ctx.path) || isAPIError(ctx.context.returned)) return;
  const result = responses[ctx.path].safeParse(ctx.context.returned);
  if (!result.success) {
    throw new APIError('INTERNAL_SERVER_ERROR', {
      code: 'AUTH_RESPONSE_INVALID', message: 'Не удалось проверить ответ сервера.',
    });
  }
  return ctx.json(result.data);
});
