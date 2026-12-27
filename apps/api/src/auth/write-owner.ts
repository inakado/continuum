import { SESSION_USER_CHANGED } from '@continuum/shared';

// Better Auth handles these HTTP endpoints outside Nest's SessionAuthGuard.
export const protectedAuthWrites = new Set([
  '/change-password', '/sign-out', '/revoke-session', '/revoke-other-sessions', '/revoke-sessions',
]);

export function writeOwnerError(expected: string | string[] | undefined | null, actual: string) {
  if (!expected) {
    return {
      status: 428 as const,
      body: { code: 'SESSION_USER_REQUIRED', message: 'Обновите страницу перед повтором действия.' },
    };
  }
  if (expected !== actual) {
    return {
      status: 412 as const,
      body: { code: SESSION_USER_CHANGED, message: 'Аккаунт изменился. Войдите в прежний аккаунт и повторите действие.' },
    };
  }
  return null;
}
