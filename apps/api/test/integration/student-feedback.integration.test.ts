import 'reflect-metadata';
import { sessionHeaders, signedCookie } from './session.fixture';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { IdentityProvisioningService } from '../../src/auth/identity-provisioning.service';
import { createBetterAuth } from '../../src/auth/better-auth.factory';

const db = new PrismaService();
const identities = new IdentityProvisioningService(db);
const origin = 'http://localhost:3001';
const password = 'Feedback-integration-test-123!';
const users: string[] = [];
let student = '', first = '', second = '';

async function session(login: string) {
  const response = await createBetterAuth(db).api.signInUsername({
    body: { username: login, password }, headers: new Headers({ origin }), asResponse: true,
  });
  return signedCookie(response);
}
function api(cookie: string, path: string, method = 'GET', body?: object) {
  return fetch('http://localhost:3000' + path, {
    method, headers: { ...sessionHeaders(cookie, method), origin, 'content-type': 'application/json' }, body: body && JSON.stringify(body),
  });
}
beforeAll(async () => {
  for (const role of ['teacher', 'teacher', 'student']) {
    const login = 'feedback-' + randomUUID();
    const account = role === 'teacher'
      ? await identities.createTeacher({ login, password, firstName: 'Тест', lastName: 'Обращения', middleName: null })
      : await identities.createStudent({ login, password, leadTeacherId: users[0], firstName: 'Тест', lastName: 'Ученик' });
    users.push(account.user.id);
    const cookie = await session(login);
    if (role === 'student') student = cookie;
    else if (!first) first = cookie;
    else second = cookie;
  }
}, 30000);
afterAll(async () => {
  await db.studentProfile.deleteMany({ where: { userId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

it('shares read, classification and completion between teachers and protects the private screenshot', async () => {
  const comment = 'Проверка ' + randomUUID();
  const input = { id: randomUUID(), comment, context: 'Механика', category: 'Теория',
    image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jNA0AAAAASUVORK5CYII=' };
  const submissions = await Promise.all([api(student, '/student/feedback', 'POST', input), api(student, '/student/feedback', 'POST', input)]);
  expect(submissions.map(r => r.status)).toEqual([201, 201]);
  expect((await api(first, '/student/feedback', 'POST', input)).status).toBe(403);
  expect((await api(student, '/teacher/feedback')).status).toBe(403);
  const rows = await (await api(first, '/teacher/feedback')).json() as { id: string; comment: string; status: string }[];
  const own = rows.filter(r => r.comment === comment);
  expect(own).toHaveLength(1);
  expect(own[0].status).toBe('Новое');
  expect(own[0]).not.toHaveProperty('image');
  const path = '/teacher/feedback/' + own[0].id;
  expect((await api(student, path + '/image')).status).toBe(403);
  expect((await api('', path + '/image')).status).toBe(401);
  expect(await (await api(second, path + '/image')).json()).toEqual({ image: input.image });
  expect((await api(first, path, 'PATCH', { action: 'read' })).status).toBe(200);
  expect(await (await api(second, '/teacher/feedback')).json()).toContainEqual(expect.objectContaining({ comment, status: 'Прочитано' }));
  await Promise.all([api(second, path, 'PATCH', { action: 'classify', category: 'Опечатка' }), api(first, path, 'PATCH', { action: 'complete' })]);
  await api(second, path, 'PATCH', { action: 'read' });
  expect(await (await api(first, '/teacher/feedback')).json()).toContainEqual(expect.objectContaining({ comment, status: 'Выполнено', category: 'Опечатка' }));
});
