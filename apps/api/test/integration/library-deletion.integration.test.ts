import 'reflect-metadata';
import { sessionHeaders, signedCookie } from './session.fixture';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SectionDeletionPreviewSchema } from '@continuum/shared';
import { IdentityProvisioningService } from '../../src/auth/identity-provisioning.service';
import { createBetterAuth } from '../../src/auth/better-auth.factory';
import { PrismaService } from '../../src/prisma/prisma.service';
import { ObjectStorageService } from '../../src/infra/storage/object-storage.service';
import { resolveObjectStorageConfig } from '../../src/infra/storage/object-storage.config';
import { LibraryAssetCleanupService } from '../../src/library/library-asset-cleanup.service';
import { LibraryWriteService } from '../../src/library/library-write.service';

const db = new PrismaService();
const storage = new ObjectStorageService(resolveObjectStorageConfig());
const origin = 'http://localhost:3001';
const root = '/teacher/library';
const teachers: string[] = [], students: string[] = [], keys: string[] = [];
let cookie = '', other = '', student = '', section = '', lesson = '';
async function request(path: string, method = 'GET', body?: object, session = cookie, site = origin) {
  const response = await fetch(`http://localhost:3000${path}`, { method, headers: { ...sessionHeaders(session, method), origin: site, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, data: await response.json() };
}
async function preview(id: string) {
  const response = await request(`${root}/sections/${id}/deletion-preview`);
  expect(response.status).toBe(200);
  const { section, revision, versionCount } = SectionDeletionPreviewSchema.parse(response.data);
  expect(section.id).toBe(id);
  return { versionCount, body: { expectedIds: section.lessons.map(row => row.id), expectedRevision: revision } };
}
async function login(username: string, password: string) {
  const response = await createBetterAuth(db).api.signInUsername({ body: { username, password }, asResponse: true, headers: new Headers({ origin }) });
  expect(response.status).toBe(200);
  return signedCookie(response);
}
const pdfBytes = Buffer.from('%PDF-1.4\nfixture deletion test');
function readPdf(path: string, session: string, range?: string, method = 'GET', ifRange?: string) {
  return fetch('http://localhost:3000' + path, {
    method, redirect: 'manual',
    headers: { cookie: session, origin, ...(range && { range }), ...(ifRange && { 'if-range': ifRange }) },
  });
}
async function checkPdfReads(path: string) {
  const full = await readPdf(path, student);
  expect(full.status).toBe(200);
  expect(full.headers.get('cache-control')).toBe('private, no-store');
  expect(full.headers.get('content-type')).toBe('application/pdf');
  expect(full.headers.get('accept-ranges')).toBe('bytes');
  expect(full.headers.get('content-disposition')).toMatch(/^inline/);
  expect(Buffer.from(await full.arrayBuffer())).toEqual(pdfBytes);
  const size = pdfBytes.length;
  for (const [range, start, end] of [['bytes=0-3', 0, 3], ['bytes=5-', 5, size - 1], ['bytes=-4', size - 4, size - 1],
    ['bytes=6-999', 6, size - 1]] as const) {
    const part = await readPdf(path, student, range);
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe(`bytes ${start}-${end}/${size}`);
    expect(part.headers.get('content-length')).toBe(String(end - start + 1));
    expect(Buffer.from(await part.arrayBuffer())).toEqual(pdfBytes.subarray(start, end + 1));
  }
  const invalid = await readPdf(path, student, `bytes=${size}-`);
  expect(invalid.status).toBe(416);
  expect(invalid.headers.get('content-range')).toBe(`bytes */${size}`);
  const head = await readPdf(path, student, 'bytes=0-2', 'HEAD');
  expect(head.status).toBe(200);
  expect(head.headers.get('content-length')).toBe(String(size));
  expect((await head.arrayBuffer()).byteLength).toBe(0);
  expect((await readPdf(path, student, 'bytes=0-2', 'GET', '"other"')).status).toBe(200);
}
async function upload(type: 'pdf' | 'tasks_pdf', id = lesson, session = cookie) {
  const bytes = pdfBytes;
  const response = await fetch(`http://localhost:3000${root}/lessons/${id}/artifacts/upload?${new URLSearchParams({ type, filename: 'fixture.pdf', sizeBytes: String(bytes.length) })}`, { method: 'PUT', headers: { ...sessionHeaders(session, 'PUT'), origin, 'Content-Type': 'application/pdf' }, body: bytes });
  const data = await response.json(); expect(response.status).toBe(200);
  const artifact = await db.lessonArtifact.findUniqueOrThrow({ where: { id: data.id }, include: { asset: true } });
  keys.push(artifact.asset.objectKey);
  return data.id as string;
}
describe('library deletion: HTTP + PostgreSQL + S3', () => {
  beforeAll(async () => {
    await db.$connect();
    const identities = new IdentityProvisioningService(db);
    for (let i = 0; i < 2; i++) {
      const username = `delete-test-${randomUUID()}`, password = 'Local-delete-test-123';
      const teacher = await identities.createTeacher({ login: username, password, firstName: 'Тест', lastName: 'Удаление', middleName: null });
      teachers.push(teacher.user.id);
      const session = await login(username, password); if (i === 0) cookie = session; else other = session;
    }
    const created = await request('/teacher/classes/students', 'POST', { requestId: randomUUID(), newClass: { title: `Удаление-${randomUUID().slice(0, 8)}`, grade: 11, academicYear: 2026 }, students: [{ lastName: 'Тест', firstName: 'Удаление', middleName: '' }] });
    expect(created.status, JSON.stringify(created.data)).toBe(201);
    const credentials = created.data.credentials[0];
    const user = await db.user.findUniqueOrThrow({ where: { login: credentials.login } }); students.push(user.id);
    student = await login(credentials.login, credentials.password);
    section = (await request(`${root}/sections`, 'POST', { title: 'Временный раздел', gradeBand: 'grade_10_11' })).data.id;
    lesson = (await request(`${root}/lessons`, 'POST', { sectionId: section, title: 'Временное занятие' })).data.id;
  }, 30000);
  afterAll(async () => {
    const assets = await db.asset.findMany({ where: { uploadedById: { in: teachers } } });
    for (const key of new Set([...keys, ...assets.map((asset) => asset.objectKey)])) await storage.deleteObject(key);
    await db.lesson.deleteMany({ where: { createdById: { in: teachers } } });
    await db.section.deleteMany({ where: { createdById: { in: teachers } } });
    await db.asset.deleteMany({ where: { uploadedById: { in: teachers } } });
    await db.libraryAssetDeletion.deleteMany({ where: { objectKey: { in: keys } } });
    await db.accessGrant.deleteMany({ where: { grantedById: { in: teachers } } });
    await db.studentProfile.deleteMany({ where: { userId: { in: students } } });
    await db.studentProvisioningBatch.deleteMany({ where: { teacherId: { in: teachers } } });
    await db.schoolClass.deleteMany({ where: { teacherId: { in: teachers } } });
    await db.user.deleteMany({ where: { id: { in: [...teachers, ...students] } } });
    await db.$disconnect();
  }, 30000);
  it('проверяет роль, origin и строгий контракт', async () => {
    const path = `${root}/lessons/${lesson}`, body = { expectedIds: [] };
    expect((await request(path, 'DELETE', body, '')).status).toBe(401);
    expect((await request(path, 'DELETE', body, student)).status).toBe(403);
    expect((await request(path, 'GET', undefined, other)).status).toBe(200);
    expect((await request(path, 'DELETE', body, cookie, 'https://foreign.example')).status).toBe(403);
    expect((await request(path, 'DELETE', {})).status).toBe(400);
    expect((await request(path, 'DELETE', { expectedIds: [randomUUID(), 'broken'] })).status).toBe(400);
    expect((await request(`${path}/artifacts/interactive`, 'DELETE', body)).status).toBe(400);
    expect(await db.lesson.count({ where: { id: lesson } })).toBe(1);
  });
  it('делит черновики, изменения и доступ к параллели между преподавателями', async () => {
    const studentId = students[0];
    expect((await request(root, 'GET', undefined, other)).data.gradeBands.flatMap((band: { sections: { id: string }[] }) => band.sections)).toEqual(expect.arrayContaining([expect.objectContaining({ id: section })]));
    expect((await request(`/student/library/lessons/${lesson}`, 'GET', undefined, student)).status).toBe(404);
    expect((await request(`${root}/lessons/${lesson}`, 'PATCH', { title: 'Общее занятие' }, other)).status).toBe(200);
    expect((await request(`${root}/sections/${section}`, 'PATCH', { title: 'Общий раздел' }, other)).status).toBe(200);
    expect((await request(`${root}/access-grants`, 'PUT', { studentId, gradeBand: 'grade_10_11', enabled: true }, other)).status).toBe(200);
    expect((await db.accessGrant.findUniqueOrThrow({ where: { studentId_gradeBand: { studentId, gradeBand: 'grade_10_11' } } })).grantedById).toBe(teachers[0]);
    for (const session of [cookie, other]) expect((await request('/teacher/students', 'GET', undefined, session)).data.students).toEqual(expect.arrayContaining([expect.objectContaining({ id: studentId, gradeBands: ['grade_10_11'] })]));
    const artifact = await upload('pdf', lesson, other);
    const teacherView = await request(`${root}/artifacts/${artifact}/view`);
    expect(teacherView.status).toBe(200);
    const teacherPath = `${root}/artifacts/${artifact}/content`;
    expect(new URL(teacherView.data.url).pathname).toBe(teacherPath);
    expect((await readPdf(teacherPath, cookie)).status).toBe(200);
    expect((await readPdf(teacherPath, student)).status).toBe(403);
    await request(`${root}/sections/${section}/publish`, 'PATCH', undefined, other);
    await request(`${root}/lessons/${lesson}/publish`, 'PATCH', undefined, other);
    const studentView = await request(`/student/library/artifacts/${artifact}/view`, 'GET', undefined, student);
    expect(studentView.status).toBe(200);
    const content = `/student/library/artifacts/${artifact}/content`;
    const url = new URL(studentView.data.url);
    expect(url.pathname).toBe(content);
    expect(url.search).toBe('');
    await checkPdfReads(content);
    expect((await readPdf(content, cookie)).status).toBe(403);
    expect((await readPdf(content, '')).status).toBe(401);
    await request(`${root}/access-grants`, 'PUT', { studentId, gradeBand: 'grade_10_11', enabled: false }, other);
    expect((await request(`/student/library/lessons/${lesson}`, 'GET', undefined, student)).status).toBe(404);
    expect((await request(`/student/library/artifacts/${artifact}/view`, 'GET', undefined, student)).status).toBe(404);
    for (const range of [undefined, 'bytes=0-2', 'bytes=999-']) {
      const revoked = await readPdf(content, student, range);
      expect(revoked.status).toBe(404);
      expect(revoked.headers.has('content-range')).toBe(false);
      expect(revoked.headers.get('content-type')).not.toContain('application/pdf');
    }
    expect((await readPdf(content, student, undefined, 'HEAD')).status).toBe(404);
    expect((await readPdf(teacherPath, other)).status).toBe(200);
    await request(`${root}/access-grants`, 'PUT', { studentId, gradeBand: 'grade_10_11', enabled: true }, other);
    // The grantor changed after a real revoke/regrant; the library stays the same.
    expect((await request(`/student/library/lessons/${lesson}`, 'GET', undefined, student)).status).toBe(200);
    expect((await readPdf(content, student, 'bytes=0-1')).status).toBe(206);
    const stored = await db.lessonArtifact.findUniqueOrThrow({ where: { id: artifact }, include: { asset: true } });
    await storage.deleteObject(stored.asset.objectKey);
    expect((await readPdf(content, student, undefined, 'HEAD')).status).toBe(404);
    expect((await readPdf(content, student)).status).toBe(404);
    await request(`${root}/lessons/${lesson}/artifacts/pdf`, 'DELETE', { expectedIds: [artifact] }, other);
    expect((await readPdf(content, student)).status).toBe(404);
    expect((await readPdf(teacherPath, other)).status).toBe(404);
  }, 30000);
  it('удаляет все версии конспекта, не возвращает старую при публикации и сохраняет задачи', async () => {
    const start = keys.length;
    const first = await upload('pdf'), second = await upload('pdf'), tasks = await upload('tasks_pdf');
    await request(`${root}/sections/${section}/publish`, 'PATCH');
    await request(`${root}/lessons/${lesson}/publish`, 'PATCH');
    expect((await request(`/student/library/artifacts/${second}/view`, 'GET', undefined, student)).status).toBe(200);
    const path = `${root}/lessons/${lesson}/artifacts/pdf`;
    expect((await request(path, 'DELETE', { expectedIds: [first] })).status).toBe(409);
    expect((await request(path, 'DELETE', { expectedIds: [first, first] })).status).toBe(400);
    expect((await request(path, 'DELETE', { expectedIds: [first, second] }, other)).status).toBe(200);
    expect(await db.lessonArtifact.count({ where: { lessonId: lesson, type: 'pdf' } })).toBe(0);
    await request(`${root}/lessons/${lesson}/publish`, 'PATCH');
    expect((await request(`/student/library/artifacts/${second}/view`, 'GET', undefined, student)).status).toBe(404);
    expect((await request(`/student/library/artifacts/${tasks}/view`, 'GET', undefined, student)).status).toBe(200);
    await new LibraryAssetCleanupService(db, storage).flush();
    expect((await storage.getObjectMeta(keys[start])).exists).toBe(false);
    expect((await storage.getObjectMeta(keys[start + 1])).exists).toBe(false);
    expect((await storage.getObjectMeta(keys[start + 2])).exists).toBe(true);
  }, 30000);
  it('не удаляет изменённое занятие и сохраняет общий asset с другой живой ссылкой', async () => {
    const before = await db.lessonArtifact.findMany({ where: { lessonId: lesson } });
    const added = await upload('pdf');
    expect((await request(`${root}/lessons/${lesson}`, 'DELETE', { expectedIds: before.map((row) => row.id) })).status).toBe(409);
    const shared = await db.lessonArtifact.findUniqueOrThrow({ where: { id: added } });
    const another = (await request(`${root}/lessons`, 'POST', { sectionId: section, title: 'Второе занятие' })).data.id;
    await db.lessonArtifact.create({ data: { lessonId: another, assetId: shared.assetId, type: 'pdf', version: 1 } });
    const ids = [...before.map((row) => row.id), added];
    expect((await request(`${root}/lessons/${lesson}`, 'DELETE', { expectedIds: ids })).status).toBe(200);
    expect(await db.asset.count({ where: { id: shared.assetId } })).toBe(1);
    expect((await request(`${root}/lessons/${lesson}`)).status).toBe(404);
    const { body } = await preview(section);
    expect(body.expectedIds).toEqual([another]);
    expect((await request(`${root}/sections/${section}`, 'DELETE', { ...body, expectedIds: [] })).status).toBe(409);
    expect((await request(`${root}/sections/${section}`, 'DELETE', body)).status).toBe(200);
    expect(await db.asset.count({ where: { id: shared.assetId } })).toBe(0);
    await new LibraryAssetCleanupService(db, storage).flush();
    expect((await storage.getObjectMeta(keys.at(-1)!)).exists).toBe(false);
    expect(await db.lesson.count({ where: { sectionId: section } })).toBe(0);
    expect(await db.section.count({ where: { id: section } })).toBe(0);
  }, 30000);
  it('удаляет пустой раздел и безопасно отклоняет повтор', async () => {
    const id = (await request(`${root}/sections`, 'POST', { title: 'Пустой', gradeBand: 'grade_7' })).data.id;
    const { body } = await preview(id);
    expect((await request(`${root}/sections/${id}`, 'DELETE', body)).status).toBe(200);
    expect((await request(`${root}/sections/${id}`, 'DELETE', body)).status).toBe(404);
    expect((await request(`${root}/sections/${id}/deletion-preview`)).status).toBe(404);
  });
  it('сохраняет раздел и файлы при добавлении черновика, замене версии или публикации', async () => {
    const id = (await request(`${root}/sections`, 'POST', { title: 'Открытый диалог', gradeBand: 'grade_8' })).data.id;
    const path = `${root}/sections/${id}`;
    const add = async (title: string) => (await request(`${root}/lessons`, 'POST', { sectionId: id, title })).data.id;
    const sibling = await add('Соседнее занятие'), target = await add('Черновики');
    await upload('tasks_pdf', sibling);
    const initial = await preview(id);
    expect(initial.versionCount).toBe(1);
    expect((await request(path + '/deletion-preview', 'GET', undefined, student)).status).toBe(403);
    expect((await request(path, 'DELETE', initial.body, student)).status).toBe(403);
    expect((await request(path, 'DELETE', { expectedIds: initial.body.expectedIds })).status).toBe(400);
    const assertPreserved = async (body: typeof initial.body, fileId: string) => {
      expect(await request(path, 'DELETE', body)).toMatchObject({ status: 409, data: { code: 'LIBRARY_CONTENT_CHANGED' } });
      expect(await db.lesson.count({ where: { sectionId: id } })).toBe(2);
      const file = await db.lessonArtifact.findUniqueOrThrow({ where: { id: fileId }, include: { asset: true } });
      expect((await storage.getObjectMeta(file.asset.objectKey)).exists).toBe(true);
      expect(await db.libraryAssetDeletion.count({ where: { objectKey: file.asset.objectKey } })).toBe(0);
    };
    const first = await upload('pdf', target, other);
    await assertPreserved(initial.body, first);
    const draft = await preview(id);
    expect(draft.versionCount).toBe(2);
    expect((await request(`${root}/lessons/${target}/artifacts/pdf`, 'DELETE', { expectedIds: [first] }, other)).status).toBe(200);
    const second = await upload('pdf', target, other);
    await assertPreserved(draft.body, second);
    const replacement = await preview(id);
    expect(replacement.versionCount).toBe(2);
    expect((await request(path + '/publish', 'PATCH', undefined, other)).status).toBe(200);
    const published = await preview(id);
    expect((await request(`${root}/lessons/${target}/publish`, 'PATCH', undefined, other)).status).toBe(200);
    await assertPreserved(published.body, second);
    const current = await preview(id);
    expect((await request(path, 'DELETE', { ...current.body, expectedIds: current.body.expectedIds.reverse() }, other)).status).toBe(200);
    expect((await request(path, 'DELETE', current.body)).status).toBe(404);
  }, 30000);

  it('повторно читает версии после ожидания транзакции загрузки', async () => {
    const id = (await request(`${root}/sections`, 'POST', { title: 'Две транзакции', gradeBand: 'grade_8' })).data.id;
    const lessonId = (await request(`${root}/lessons`, 'POST', { sectionId: id, title: 'Занятие' })).data.id;
    const first = await upload('pdf', lessonId);
    const { assetId } = await db.lessonArtifact.findUniqueOrThrow({ where: { id: first } });
    const { body } = await preview(id);
    const { deletion } = await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM lessons WHERE id = ${lessonId}::uuid FOR UPDATE`;
      await tx.lessonArtifact.create({ data: { lessonId, assetId, type: 'pdf', version: 2 } });
      const deletion = request(`${root}/sections/${id}`, 'DELETE', body, other);
      await vi.waitFor(async () => {
        const [row] = await tx.$queryRaw<{ waiting: boolean }[]>`
          SELECT EXISTS (SELECT 1 FROM pg_stat_activity
                         WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))) AS waiting`;
        expect(row.waiting).toBe(true);
      }, { timeout: 5000 });
      return { deletion };
    }, { timeout: 10000 });
    expect(await deletion).toMatchObject({ status: 409, data: { code: 'LIBRARY_CONTENT_CHANGED' } });
    expect((await preview(id)).versionCount).toBe(2);
  }, 30000);

  it('не оставляет файл, если занятие удалено во время загрузки', async () => {
    const sectionId = (await request(`${root}/sections`, 'POST', { title: 'Гонка загрузки', gradeBand: 'grade_7' })).data.id;
    const lessonId = (await request(`${root}/lessons`, 'POST', { sectionId, title: 'Временное' })).data.id;
    const uploaded = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
    let objectKey = '';
    const delayed = {
      putObject: async (input: Parameters<ObjectStorageService['putObject']>[0]) => {
        objectKey = input.key; keys.push(objectKey);
        await storage.putObject(input); uploaded.resolve(); await release.promise;
      },
      deleteObject: storage.deleteObject.bind(storage),
    } as ObjectStorageService;
    const writes = new LibraryWriteService(db, delayed);
    const bytes = Buffer.from('%PDF-1.4\nracing upload');
    const pending = writes.uploadArtifact(teachers[0], lessonId, { type: 'pdf', filename: 'race.pdf', contentType: 'application/pdf', sizeBytes: bytes.length }, String(bytes.length), Readable.from([bytes]));
    await uploaded.promise;
    try { expect((await request(`${root}/lessons/${lessonId}`, 'DELETE', { expectedIds: [] })).status).toBe(200); }
    finally { release.resolve(); }
    await expect(pending).rejects.toMatchObject({ status: 404 });
    expect((await storage.getObjectMeta(objectKey)).exists).toBe(false);
    expect(await db.asset.count({ where: { objectKey } })).toBe(0);
  }, 30000);
});
