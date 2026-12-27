const apiUrl = process.env.API_URL || 'http://localhost:3000';
const origin = process.env.AUTH_SMOKE_ORIGIN || 'http://localhost:3001';
const username = process.env.AUTH_SMOKE_LOGIN || 'teacher1';
const password = process.env.AUTH_SMOKE_PASSWORD || 'Pass123!';
const protectedPath = process.env.AUTH_SMOKE_PROTECTED_PATH || '/me';

const check = async (step, path, expected, options) => {
  let response;
  try {
    response = await fetch(`${apiUrl}${path}`, { ...options, redirect: 'manual' });
    if (path !== '/auth/sign-in/username' || response.status !== expected) await response.body?.cancel();
  } catch {
    throw new Error(`${step}: request failed`);
  }
  if (response.status !== expected) throw new Error(`${step}: got ${response.status}, expected ${expected}`);
  console.log(`OK   ${step} (${response.status})`);
  return response;
};

const signIn = await check('username sign-in', '/auth/sign-in/username', 200, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin },
  body: JSON.stringify({ username, password }),
});

const owner = await signIn.json().then(data => data?.user?.id).catch(() => null);
if (!owner) throw new Error('username sign-in: user id is missing');
const cookies = signIn.headers
  .getSetCookie()
  .map((value) => value.split(';', 1)[0])
  .join('; ');
if (!cookies) throw new Error('username sign-in: session cookie is missing');

await check('session', '/auth/get-session', 200, { headers: { cookie: cookies } });
await check('role-protected route', protectedPath, 200, { headers: { cookie: cookies } });

await check('foreign-origin sign-out', '/auth/sign-out', 403, {
  method: 'POST',
  headers: { cookie: cookies, 'x-continuum-user-id': owner, origin: 'https://evil.example' },
});

await check('sign-out', '/auth/sign-out', 200, {
  method: 'POST',
  headers: { cookie: cookies, 'x-continuum-user-id': owner, origin },
});

await check('protected route after sign-out', protectedPath, 401, {
  headers: { cookie: cookies },
});

console.log('Better Auth smoke passed.');
