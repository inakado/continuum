import { createAuthClient } from 'better-auth/react';
import { usernameClient } from 'better-auth/client/plugins';
import { z } from 'zod';
import { BrowserAuthUserSchema, EXPECTED_USER_HEADER } from '@continuum/shared';
import { ApiError } from '@/lib/api/client';
import { resolveAuthBaseUrl } from './base-url';
import { notifySessionChange } from './session-change';

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000';

const client = createAuthClient({
  baseURL: resolveAuthBaseUrl(apiBaseUrl),
  plugins: [usernameClient()],
  fetchOptions: { credentials: 'include' },
});

const AuthUserSchema = BrowserAuthUserSchema.extend({ isActive: z.literal(true) });
const AuthSessionSchema = z.object({ user: AuthUserSchema });

export type AuthPrincipal = {
  id: string;
  login: string;
  name: string;
  role: z.infer<typeof AuthUserSchema>['role'];
};

const mapPrincipal = (value: unknown): AuthPrincipal => {
  const parsed = AuthUserSchema.safeParse(value);
  if (!parsed.success) {
    throw new ApiError(500, 'Сервер вернул некорректные данные входа.', 'AUTH_RESPONSE_INVALID');
  }
  return {
    id: parsed.data.id,
    login: parsed.data.username,
    name: parsed.data.name,
    role: parsed.data.role,
  };
};

const mapError = (error: {
  status?: number;
  statusCode?: number;
  message?: string;
  code?: string;
}) =>
  new ApiError(
    error.status ?? error.statusCode ?? 500,
    error.message || 'Не удалось проверить учётную запись.',
    error.code,
  );

// Serialize cookie replacements across same-origin tabs. A delayed sign-out response
// must finish before the browser applies a new sign-in cookie.
async function changeCookie<T>(operation: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' && navigator.locks;
  return locks ? await locks.request('continuum:auth-cookie', operation) : operation();
}

export const authApi = {
  async signIn(login: string, password: string) {
    const result = await changeCookie(() => client.signIn.username({ username: login, password }));
    if (result.error) throw mapError(result.error);
    const user = mapPrincipal(result.data?.user);
    notifySessionChange();
    return { user };
  },

  async getSession(): Promise<{ user: AuthPrincipal } | null> {
    const result = await client.getSession();
    if (result.error) throw mapError(result.error);
    if (!result.data) return null;
    const session = AuthSessionSchema.safeParse(result.data);
    if (!session.success) {
      throw new ApiError(500, 'Сервер вернул некорректные данные входа.', 'AUTH_RESPONSE_INVALID');
    }
    return { user: mapPrincipal(session.data.user) };
  },

  async signOut(expectedUserId: string) {
    const result = await changeCookie(() => client.signOut({
      fetchOptions: { headers: { [EXPECTED_USER_HEADER]: expectedUserId } },
    }));
    if (result.error) throw mapError(result.error);
    notifySessionChange();
    return result.data;
  },
};
