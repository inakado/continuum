import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, realpath, rm, symlink, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { downloadSolution, sha256, writeJson } from './client.mjs';
import { uploadDraft } from './commands.mjs';
import { reviewerWorkspace } from './workspace.mjs';

const origin = 'https://example.test', apiPrefix = '/api', profile = 'qa';
const id = randomUUID(), teacher = randomUUID(), colleague = randomUUID(), now = '2026-12-27T00:00:00Z';
const source = {
  id, assignmentId: id, recipientId: id, versionId: id, taskId: id, number: 1,
  title: 'Задача', statement: 'Условие', maxPoints: 1, source: null, sourceRevision: 1,
  locked: false, review: null, publishedRevision: null, photos: [], images: [],
};
const feedback = { examDeductions: [], teacherCriteria: [{ text: 'Верный ответ.', met: true }] };
async function fixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'reviewer-owner-')));
  t.after(() => rm(root, { force: true, recursive: true }));
  const requests = [];
  function client(userId, overrides = {}) {
    const keyId = randomUUID();
    async function api(path) {
      requests.push(path);
      if (path === '/reviewer/v1/me') return { userId, keyId, login: 'same', expiresAt: null, scopes: ['read', 'draft:write', 'publish'], classIds: [id], studentIds: [] };
      if (path === '/reviewer/v1/solutions/' + id) return source;
      if (path.endsWith('/draft')) return { id, revision: 1, sourceRevision: 1, points: 1, reportId: null, authorUserId: userId, savedAt: now };
      if (path.startsWith('/reviewer/v1/publications')) return { id, publishedAt: now, items: [{ reviewId: id, reviewRevision: 1, solutionId: id, points: 1 }] };
      assert.fail('unexpected API request');
    }
    return reviewerWorkspace({ root, profile, api, origin, apiPrefix, ...overrides });
  }
  async function prepare() {
    const { manifestPath } = await client(teacher).download(id);
    const feedbackPath = join(dirname(manifestPath), 'feedback.json');
    await writeJson(feedbackPath, feedback);
    return { manifestPath, feedbackPath, points: 1 };
  }
  return { root, requests, client, prepare };
}

test('switching owner on the same profile blocks old manifests and selections before any write', async t => {
  const { client, prepare, requests } = await fixture(t);
  const args = await prepare();
  const uploaded = await client(teacher).upload(args);
  const input = join(dirname(args.manifestPath), 'selection.json');
  await writeJson(input, { requestId: id, items: [uploaded.publicationItem] });
  requests.length = 0;
  await assert.rejects(client(colleague).upload(args), /профиля/);
  await assert.rejects(client(colleague).publishSelection(input), /профиля/);
  assert.deepEqual(requests, ['/reviewer/v1/me', '/reviewer/v1/me']);
  // Same owner with a replacement key can resume and clean the confirmed job.
  const replay = await client(teacher).upload(args);
  assert.equal(replay.operationPath, uploaded.operationPath);
  const result = await client(teacher).publishSelection(input);
  assert.equal(result.cleanup.cleaned.length, 1);
});

test('a matching receipt seen by a colleague cannot clean an earlier owner’s files', async t => {
  const { client, prepare } = await fixture(t);
  const args = await prepare();
  await client(teacher).upload(args);
  const other = client(colleague);
  const result = await other.receipt(id);
  assert.deepEqual(result.cleanup, { cleaned: [], retained: [] });
  assert.deepEqual(JSON.parse(await readFile(args.feedbackPath)), feedback);
  assert.equal((await client(teacher).receipt(id)).cleanup.cleaned.length, 1);
  await assert.rejects(readFile(args.feedbackPath), { code: 'ENOENT' });
});

test('downloads require a verified user and separate site, profile, prefix and owner', async t => {
  const { client, requests } = await fixture(t);
  await assert.rejects(client(null).download(id));
  assert.deepEqual(requests, ['/reviewer/v1/me']);
  const roots = new Set();
  for (const account of [client(teacher), client(colleague), client(teacher, { profile: 'other' }),
    client(teacher, { origin: 'https://other.test' }), client(teacher, { apiPrefix: '' })]) {
    const { manifestPath } = await account.download(id);
    roots.add(dirname(dirname(dirname(manifestPath))));
  }
  assert.equal(roots.size, 5);
});

test('legacy directories remain untouched and cannot be claimed by the next login', async t => {
  const { root, client } = await fixture(t);
  const legacy = join(root, 'data', profile, sha256(origin + apiPrefix).slice(0, 16), id, randomUUID());
  const manifestPath = await downloadSolution(async () => source, id, legacy, origin);
  const feedbackPath = join(legacy, 'feedback.json');
  await writeJson(feedbackPath, feedback);
  // An actual completed draft in data/ would be eligible for cleanup by a v1 client.
  const draft = await uploadDraft(async () => ({
    id, revision: 1, sourceRevision: 1, points: 1, reportId: null, authorUserId: teacher, savedAt: now,
  }), { manifestPath, feedbackPath, points: 1, origin, apiPrefix });
  const files = [manifestPath, feedbackPath, join(legacy, 'managed.json'), draft.operationPath];
  const snapshot = () => Promise.all(files.map(path => readFile(path)));
  const before = await snapshot();
  await assert.rejects(client(teacher).upload({ manifestPath, feedbackPath, points: 1 }), /профиля/);
  for (const owner of [colleague, teacher]) {
    assert.deepEqual((await client(owner).receipt(id)).cleanup, { cleaned: [], retained: [] });
    assert.deepEqual(await snapshot(), before);
  }
});

test('a path through another owner’s directory is refused for both a draft and a receipt', async t => {
  const { client, prepare } = await fixture(t);
  const args = await prepare();
  await client(teacher).upload(args);
  const other = client(colleague);
  const { manifestPath } = await other.download(id);
  const feedbackPath = join(dirname(manifestPath), 'feedback.json');
  await symlink(args.feedbackPath, feedbackPath);
  await assert.rejects(other.upload({ manifestPath, feedbackPath, points: 1 }), /профиля/);
  await unlink(feedbackPath);
  const alias = join(dirname(manifestPath), 'alias');
  await symlink(dirname(args.manifestPath), alias);
  await assert.rejects(other.upload({
    manifestPath: join(alias, 'source.json'), feedbackPath: join(alias, 'feedback.json'), points: 1,
  }), /профиля/);
  await assert.rejects(other.publishSelection(join(alias, 'selection.json')), /профиля/);
  assert.deepEqual(JSON.parse(await readFile(args.feedbackPath)), feedback);
});
