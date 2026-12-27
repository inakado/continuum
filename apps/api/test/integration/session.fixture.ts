import { EXPECTED_USER_HEADER } from '@continuum/shared';

// Bind the expected principal once at login, including for later retries.
const owners = new Map<string, string>();
export async function signedCookie(response: Response) {
  const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const { user } = await response.clone().json();
  if (!cookie || typeof user?.id !== 'string') throw new Error('Test login did not return a session.');
  owners.set(cookie, user.id);
  return cookie;
}

export function sessionHeaders(cookie: string, method: string) {
  const id = owners.get(cookie);
  return { cookie, ...(id && method.toUpperCase() !== 'GET' ? { [EXPECTED_USER_HEADER]: id } : {}) };
}
