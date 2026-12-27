import 'reflect-metadata';
import { EXPECTED_USER_HEADER, SESSION_USER_CHANGED } from '@continuum/shared';
import { sessionHeaders, signedCookie } from './session.fixture';
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { IdentityProvisioningService } from '../../src/auth/identity-provisioning.service';
import { createBetterAuth } from '../../src/auth/better-auth.factory';

const db = new PrismaService(), identities = new IdentityProvisioningService(db);
const origin = 'http://localhost:3001', password = 'Auth-security-test-123!';
const users: string[] = [];
let teacherId = '', studentId = '', teacherLogin = '', teacherEmail = '', teacher = '', student = '', admin = '';
const clientIp = () => `2001:db8:${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}::1`;
function api(path: string, method = 'GET', body?: object, cookie = '', requestOrigin = origin, ip = clientIp()) {
  return fetch(`http://localhost:3000${path}`, { method, headers: { origin: requestOrigin, ...sessionHeaders(cookie, method), 'content-type': 'application/json', 'x-real-ip': ip }, body: body === undefined ? undefined : JSON.stringify(body) });
}
async function session(login: string) {
  const response = await createBetterAuth(db).api.signInUsername({ body: { username: login, password }, headers: new Headers({ origin }), asResponse: true });
  return signedCookie(response);
}
beforeAll(async () => {
  await db.$connect();
  for (const role of ['teacher', 'student', 'admin'] as const) {
    const login = `auth-${role}-${randomUUID()}`;
    const created = role === 'student'
      ? await identities.createStudent({ login, password, leadTeacherId: teacherId, firstName: 'Тест', lastName: 'Авторизация' })
      : await identities.createTeacher({ login, password, firstName: 'Тест', lastName: 'Авторизация', middleName: null });
    users.push(created.user.id);
    if (role === 'teacher') { teacherId = created.user.id; teacherLogin = login; teacher = await session(login); teacherEmail = (await db.user.findUniqueOrThrow({ where: { id: teacherId } })).email; }
    else if (role === 'student') { studentId = created.user.id; student = await session(login); }
    else { await db.user.update({ where: { id: created.user.id }, data: { role: 'admin' } }); admin = await session(login); }
  }
}, 30000);
afterAll(async () => {
  await db.apikey.deleteMany({ where: { referenceId: { in: users } } });
  await db.studentProfile.deleteMany({ where: { userId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

const publicUserKeys = ['id', 'isActive', 'name', 'role', 'username'];
const publicSessionKeys = ['createdAt', 'expiresAt', 'id', 'userId'];
const fields = (row: object) => Object.keys(row).sort();

it('authenticates over HTTP and keeps teacher, student, admin and anonymous boundaries', async () => {
  const login = await api('/auth/sign-in/username', 'POST', { username: teacherLogin, password });
  expect(login.status).toBe(200);
  const cookies = login.headers.getSetCookie();
  const sessionCookie = cookies.find(value => value.split('=')[0].endsWith('.session_token'));
  expect(Boolean(sessionCookie)).toBe(true);
  for (const attribute of ['httponly', 'samesite=lax', 'path=/', 'max-age=1209600']) {
    expect(sessionCookie?.toLowerCase().split(/;\s*/).includes(attribute), attribute).toBe(true);
  }
  expect(/;\s*domain=/i.test(sessionCookie ?? '')).toBe(false);
  expect(login.headers.get('cache-control')).toContain('no-store');
  const cookie = cookies.map((value) => value.split(';')[0]).join('; ');
  const signedIn = await login.json();
  expect(fields(signedIn)).toEqual(['redirect', 'user']);
  expect(fields(signedIn.user)).toEqual(publicUserKeys);
  const restored = await (await api('/auth/get-session', 'GET', undefined, cookie)).json();
  expect(fields(restored)).toEqual(['session', 'user']);
  expect(fields(restored.user)).toEqual(publicUserKeys);
  expect(fields(restored.session)).toEqual(publicSessionKeys);
  expect(restored.user.id).toBe(teacherId);
  expect(restored.session.userId).toBe(teacherId);
  expect(await (await api('/auth/get-session')).json()).toBeNull();
  const principal = await (await api('/me', 'GET', undefined, cookie)).json();
  expect('token' in principal || 'token' in principal.user || 'session' in principal).toBe(false);
  expect(principal.user.id === teacherId && principal.user.role === 'teacher').toBe(true);
  expect((await api('/teacher/students', 'GET', undefined, student)).status).toBe(403);
  expect((await api('/student/assessment-works', 'GET', undefined, teacher)).status).toBe(403);
  expect(await (await api('/me', 'GET', undefined, admin)).json()).toMatchObject({ user: { role: 'admin' } });
  expect((await api('/teacher/students', 'GET', undefined, admin)).status).toBe(403);
  expect((await api('/me')).status).toBe(401);
  expect((await api('/me', 'GET', undefined, `${cookie}tampered`)).status).toBe(401);
});

it('keeps public signup, email login, self role changes and API-key management closed', async () => {
  const attempts = [
    ['/auth/sign-up/email', { email: teacherEmail, password, name: 'Escalation', role: 'admin' }],
    ['/auth/sign-in/email', { email: teacherEmail, password }],
    ['/auth/update-user', { role: 'admin', isActive: true, username: teacherLogin }],
    ['/auth/api-key/create', { name: 'Forbidden key', userId: teacherId }],
  ] as const;
  for (const [path, body] of attempts) expect((await api(path, 'POST', body, student)).status).toBe(404);
  for (const path of ['api-key/get', 'api-key/list']) {
    expect((await api('/auth/' + path, 'GET', undefined, teacher)).status, path).toBe(404);
  }
  for (const path of ['api-key/update', 'api-key/delete', 'api-key/delete-all-expired-api-keys', 'is-username-available', 'change-email', 'request-password-reset', 'reset-password', 'delete-user']) {
    expect((await api('/auth/' + path, 'POST', {}, teacher)).status, path).toBe(404);
  }
  expect((await db.user.findUniqueOrThrow({ where: { id: studentId } })).role).toBe('student');
});

it('keeps the native session for server-side Better Auth consumers', async () => {
  const auth = createBetterAuth(db);
  const current = await auth.api.getSession({ headers: new Headers({ cookie: teacher, origin }) });
  expect(current?.user.id === teacherId).toBe(true);
  expect(Boolean(current?.session.token)).toBe(true);
  expect(current?.session.expiresAt instanceof Date).toBe(true);
});

it('lists and revokes individual, other and all sessions of the same account only', async () => {
  const login = 'sessions-' + randomUUID();
  const { user } = await identities.createTeacher({ login, password, firstName: 'Тест', lastName: 'Сеансы', middleName: null });
  users.push(user.id);
  const first = await session(login);
  const { token } = await db.session.findFirstOrThrow({ where: { userId: user.id }, select: { token: true } });
  const second = await session(login);
  const activeCount = () => db.session.count({ where: { userId: user.id } });
  const status = async (cookie: string) => (await api('/me', 'GET', undefined, cookie)).status;
  const response = await api('/auth/list-sessions', 'GET', undefined, second);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toContain('no-store');
  const sessions = await response.json() as { userId: string }[];
  expect(sessions.length).toBe(2);
  expect(sessions.every(entry => entry.userId === user.id)).toBe(true);
  for (const entry of sessions) expect(fields(entry)).toEqual(publicSessionKeys);
  expect((await api('/auth/revoke-session', 'POST', { token }, teacher)).status).toBe(200);
  expect(await status(first)).toBe(200);
  expect(await activeCount()).toBe(2);
  expect((await api('/auth/revoke-session', 'POST', { token }, second)).status).toBe(200);
  expect(await status(first)).toBe(401);
  expect(await status(second)).toBe(200);
  const third = await session(login);
  expect((await api('/auth/revoke-other-sessions', 'POST', {}, third)).status).toBe(200);
  expect(await status(second)).toBe(401);
  expect(await status(third)).toBe(200);
  expect(await activeCount()).toBe(1);
  const fourth = await session(login);
  expect((await api('/auth/revoke-sessions', 'POST', {}, third)).status).toBe(200);
  expect(await status(third)).toBe(401);
  expect(await status(fourth)).toBe(401);
  expect(await activeCount()).toBe(0);
  expect(await status(teacher)).toBe(200);
}, 15000);

it('revokes only an owned session by public id, with no token in either public response', async () => {
  const login = 'ids-' + randomUUID();
  const { user } = await identities.createTeacher({ login, password, firstName: 'Тест', lastName: 'Сеансы', middleName: null });
  users.push(user.id);
  const first = await session(login);
  const second = await session(login);
  const current = await (await api('/auth/get-session', 'GET', undefined, second)).json();
  const sessions = await (await api('/auth/list-sessions', 'GET', undefined, second)).json() as { id: string }[];
  expect(sessions.length).toBe(2);
  const other = sessions.find(row => row.id !== current.session.id)!;
  const path = '/me/sessions/' + other.id;
  expect((await api(path, 'DELETE')).status).toBe(401);
  expect((await api(path, 'DELETE', undefined, teacher)).status).toBe(204);
  expect((await api(path, 'DELETE', undefined, second, 'https://foreign.test')).status).toBe(403);
  expect((await api('/me', 'GET', undefined, first)).status).toBe(200);
  expect((await api(path, 'DELETE', undefined, second)).status).toBe(204);
  expect((await api(path, 'DELETE', undefined, second)).status).toBe(204);
  expect((await api('/me', 'GET', undefined, first)).status).toBe(401);
  expect((await api('/me', 'GET', undefined, second)).status).toBe(200);
  expect((await api('/me/sessions/not-a-uuid', 'DELETE', undefined, second)).status).toBe(400);
});

it('rejects foreign origins and preserves the session until a legitimate logout', async () => {
  const cookie = await session(teacherLogin);
  expect((await api('/auth/sign-in/username', 'POST', { username: teacherLogin, password }, '', 'https://outside.invalid')).status).toBe(403);
  expect((await api('/auth/sign-out', 'POST', {}, cookie, 'https://outside.invalid')).status).toBe(403);
  expect((await api('/me', 'GET', undefined, cookie)).status).toBe(200);
  expect((await api('/auth/sign-out', 'POST', {}, cookie)).status).toBe(200);
  expect((await api('/me', 'GET', undefined, cookie)).status).toBe(401);
});

it('does not turn a valid API key into a teacher session through either header', async () => {
  const auth = createBetterAuth(db);
  const key = await auth.api.createApiKey({ body: { userId: teacherId, name: 'Session isolation', prefix: 'ctm_', expiresIn: 86400 } });
  expect((await auth.api.verifyApiKey({ body: { key: key.key } })).valid).toBe(true);
  for (const headers of [{ 'x-api-key': key.key }, { authorization: `Bearer ${key.key}` }]) {
    expect((await fetch('http://localhost:3000/me', { headers })).status).toBe(401);
    expect((await fetch('http://localhost:3000/teacher/students', { headers })).status).toBe(401);
  }
});

it('enforces the real five-attempt login limit without disabling password checks', async () => {
  const ip = clientIp(), username = `missing-${randomUUID()}`;
  for (let n = 0; n < 5; n++) expect((await api('/auth/sign-in/username', 'POST', { username, password }, '', origin, ip)).status).toBe(401);
  const blocked = await api('/auth/sign-in/username', 'POST', { username, password }, '', origin, ip);
  expect(blocked.status).toBe(429);
  expect(Number(blocked.headers.get('x-retry-after'))).toBeGreaterThan(0);
  expect(blocked.headers.get('content-type')).toContain('application/json');
});

it('rejects stale and legacy writes before a shared edit or a retry, and allows the original user', async () => {
  const login = 'peer-' + randomUUID();
  const { user } = await identities.createTeacher({ login, password, firstName: 'Тест', lastName: 'Коллега', middleName: null });
  users.push(user.id);
  const colleague = await session(login);
  const id = randomUUID();
  const request = (cookie: string, expected?: string) => fetch('http://localhost:3000/teacher/assessment-works', {
    method: 'POST', body: JSON.stringify({ id, title: 'Работа', gradeBand: 'grade_10_11' }),
    headers: { cookie, origin, 'content-type': 'application/json', ...(expected && { [EXPECTED_USER_HEADER]: expected }) },
  });
  try {
    // A poll from a stale tab must not mistake a different account's 404 for a revoked assignment.
    const check = await fetch('http://localhost:3000/student/assessment-works/' + id + '/availability', {
      headers: { cookie: student, origin, [EXPECTED_USER_HEADER]: teacherId },
    });
    expect(check.status).toBe(412);
    expect((await check.json()).code).toBe(SESSION_USER_CHANGED);
    expect((await request('', teacherId)).status).toBe(401);
    expect((await request(colleague)).status).toBe(428);
    const stale = await request(colleague, teacherId);
    expect(stale.status).toBe(412);
    expect(await stale.json()).toMatchObject({ code: SESSION_USER_CHANGED });
    expect(stale.headers.get('cache-control')).toContain('no-store');
    expect(await db.assessmentWork.count({ where: { id } })).toBe(0);
    expect((await request(teacher, teacherId)).status).toBe(201);
    expect((await request(colleague, teacherId)).status).toBe(412);
    expect((await request(await session(teacherLogin), teacherId)).status).toBe(201);
    const created = await db.assessmentWork.findUniqueOrThrow({ where: { id } });
    expect(created.teacherId).toBe(teacherId);
    expect(created.revision).toBe(1);
    expect((await api('/teacher/assessment-works/' + id, 'GET', undefined, colleague)).status).toBe(200);
  } finally {
    await db.assessmentWork.deleteMany({ where: { id } });
  }
});

it('protects every HTTP session operation including logout after a cookie change', async () => {
  const cookie = await session(teacherLogin);
  const write = (path: string, expected?: string) => fetch('http://localhost:3000/auth/' + path, {
    method: 'POST', headers: { cookie, origin, 'content-type': 'application/json', ...(expected && { [EXPECTED_USER_HEADER]: expected }) },
    body: JSON.stringify({ currentPassword: password, newPassword: 'Unused-' + randomUUID(), token: 'unused' }),
  });
  expect((await write('sign-out')).status).toBe(428);
  for (const path of ['change-password', 'revoke-session', 'revoke-other-sessions', 'revoke-sessions', 'sign-out']) {
    const failed = await write(path, studentId);
    expect(failed.status, path).toBe(412);
    expect((await failed.json()).code).toBe(SESSION_USER_CHANGED);
  }
  expect((await api('/me', 'GET', undefined, cookie)).status).toBe(200);
  expect((await api('/me', 'GET', undefined, teacher)).status).toBe(200);
});

it('checks the origin of session writes before changing shared data or submitting feedback', async () => {
  const title = randomUUID();
  const requestId = randomUUID();
  const gradeBand = 'grade_7';
  const outside = 'https://outside.invalid';
  const row = await db.schoolClass.create({ data: { title, grade: 7, academicYear: 2026, teacherId } });
  try {
    const responses = [
      await api('/student/feedback', 'POST', { id: requestId, comment: 'Проверка', category: 'Другое', context: 'Тест', image: null }, student, outside),
      await api('/teacher/library/access-grants', 'PUT', { studentId, gradeBand, enabled: true }, teacher, outside),
      await api('/teacher/classes/' + row.id, 'PATCH', { isArchived: true }, teacher, outside),
      await api('/teacher/classes/' + row.id, 'DELETE', { deleteStudents: false }, teacher, outside),
    ];
    expect(responses.map(result => result.status)).toEqual([403, 403, 403, 403]);
    expect(await db.feedbackReport.count({ where: { studentId, requestId } })).toBe(0);
    expect(await db.accessGrant.count({ where: { studentId, gradeBand } })).toBe(0);
    expect(await db.schoolClass.findUnique({ where: { id: row.id } })).toMatchObject({ isArchived: false });
    expect((await api('/teacher/classes/' + row.id, 'PATCH', { isArchived: true }, teacher)).status).toBe(200);
    expect((await db.schoolClass.findUniqueOrThrow({ where: { id: row.id } })).isArchived).toBe(true);
  } finally {
    await db.accessGrant.deleteMany({ where: { studentId, gradeBand } });
    await db.schoolClass.deleteMany({ where: { id: row.id } });
  }
});

it('does not cache identity, session, protected directories or authorization errors', async () => {
  const cases = [
    ['/me', teacher, 200],
    ['/auth/get-session', teacher, 200],
    ['/teacher/classes', teacher, 200],
    ['/teacher/students', teacher, 200],
    ['/student/library', student, 200],
    ['/me', '', 401],
    ['/teacher/students', student, 403],
  ] as const;
  for (const [path, cookie, status] of cases) {
    const response = await api(path, 'GET', undefined, cookie);
    expect(response.status, path).toBe(status);
    expect.soft(response.headers.get('cache-control'), path).toContain('no-store');
  }
});

it.each([{}, { revokeOtherSessions: false }])('revokes all previous sessions on password change with %j', async (options) => {
  const login = 'change-' + randomUUID();
  const created = await identities.createTeacher({ login, password, firstName: 'Тест', lastName: 'Смена', middleName: null });
  users.push(created.user.id);
  const current = await session(login);
  const other = await session(login);
  const newPassword = randomBytes(18).toString('hex');
  const change = (currentPassword: string) => api('/auth/change-password', 'POST', { currentPassword, newPassword, ...options }, current);
  expect((await change('wrong')).status).toBe(400);
  expect((await api('/me', 'GET', undefined, other)).status).toBe(200);
  const changed = await change(password);
  expect(changed.status).toBe(200);
  const payload = await changed.json();
  expect(fields(payload)).toEqual(['user']);
  expect(fields(payload.user)).toEqual(publicUserKeys);
  const refreshed = changed.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  expect((await api('/me', 'GET', undefined, other)).status).toBe(401);
  expect((await api('/me', 'GET', undefined, current)).status).toBe(401);
  expect((await api('/me', 'GET', undefined, refreshed)).status).toBe(200);
  expect(await db.session.count({ where: { userId: created.user.id } })).toBe(1);
}, 15000);
