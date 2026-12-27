import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, unlink, rename, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadSolution, sha256, writeJson } from './client.mjs';
import { uploadDraft, publish, publicationStatus } from './commands.mjs';

const id = '11111111-1111-4111-8111-111111111111';
test('lost draft response replays the same report, PDF and request; publish uses explicit immutable selection', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'reviewer-command-test-'));
  try {
    const source = { id, assignmentId: id, recipientId: id, versionId: id, taskId: id, number: 1, title: 'Задача', statement: 'Условие', maxPoints: 2, source: null, sourceRevision: 1, locked: false, review: null, publishedRevision: null, photos: [], images: [] };
    const manifestPath = await downloadSolution(async () => source, id, dir, 'https://example.test');
    const pdfPath = join(dir, 'review.pdf');
    await writeFile(pdfPath, '%PDF-1.7\nreport\n%%EOF');
    const writes = [];
    let lost = true;
    let reportId;
    const api = async (path, options) => {
      const body = options.body;
      writes.push({ path, body });
      if (path.endsWith('/file')) return { id: reportId, solutionId: id, sourceRevision: 1, ready: true, sha256: sha256(body), sizeBytes: body.length };
      if (path.startsWith('/reviewer/v1/reports/')) { reportId = path.split('/').at(-1); return {}; }
      if (path.endsWith('/draft')) {
        if (lost) { lost = false; throw new Error('connection lost after server commit'); }
        return { id, revision: 1, sourceRevision: 1, points: body.points, reportId: body.reportId, authorUserId: id, savedAt: '2026-10-18T00:00:00.000Z' };
      }
      return { id: body.requestId, publishedAt: '2026-10-18T00:00:00.000Z', items: [{ reviewId: id, reviewRevision: 1, solutionId: id, points: 2 }] };
    };
    const args = { manifestPath, pdfPath, points: 2, origin: 'https://example.test' };
    await assert.rejects(uploadDraft(api, args), /connection lost/);
    const result = await uploadDraft(api, args);
    assert.deepEqual(writes.slice(0, 3), writes.slice(3, 6));
    assert.equal(JSON.parse(await readFile(result.operationPath)).review.points, 2);
    const publicationPath = join(dir, 'publication.json');
    const body = { requestId: id, items: [result.publicationItem] };
    await writeJson(publicationPath, body);
    await publish(api, publicationPath);
    assert.deepEqual(writes.at(-1).body, body);
    await publish(api, publicationPath);
    assert.deepEqual(writes.at(-1).body, body);
    await writeJson(publicationPath, { requestId: id, items: [] });
    await assert.rejects(publish(api, publicationPath));
    await assert.rejects(uploadDraft(api, { ...args, points: 3 }), /Баллы/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('publish keeps files on network loss and cleans exactly the confirmed local review on retry', async () => {
  const root = await mkdtemp(join(tmpdir(), 'reviewer-publish-clean-'));
  const directory = join(root, id, 'job'), origin = 'https://example.test';
  try {
    const source = { id, assignmentId:id, recipientId:id, versionId:id, taskId:id, number:1, title:'Задача', statement:'Условие', maxPoints:2, source:null, sourceRevision:1, locked:false, review:null, publishedRevision:null, photos:[{id, contentType:'image/png',sizeBytes:3,sha256:sha256('abc'),downloadPath:`/reviewer/v1/solutions/${id}/photos/${id}?sourceRevision=1`}],images:[] };
    const manifestPath = await downloadSolution(async path => path.endsWith(id) ? source : new Response('abc'), id, directory, origin);
    const pdfPath = join(directory, 'review.pdf'); await writeFile(pdfPath, '%PDF-1.7 review');
    await writeFile(join(directory, 'evaluation.json'), 'Разбор ученика');
    let reportId, lost = true;
    const publication = {id, publishedAt:'2026-10-31T00:00:00Z', items:[{reviewId:id,reviewRevision:1,solutionId:id,points:2}]};
    const api = async (path, {body}) => {
      if (path.endsWith('/file')) return {id:reportId,solutionId:id,sourceRevision:1,ready:true,sha256:sha256(body),sizeBytes:body.length};
      if (path.includes('/reports/')) {reportId=path.split('/').at(-1);return {};}
      if (path.endsWith('/draft')) return {id, revision:1,sourceRevision:1,points:2,reportId,authorUserId:id,savedAt:'2026-10-31T00:00:00Z'};
      if (lost) {lost=false;throw new Error('response lost after commit');}
      return publication;
    };
    const draft=await uploadDraft(api,{manifestPath,pdfPath,points:2,origin});
    assert.equal(await readFile(pdfPath,'utf8'),'%PDF-1.7 review');
    const input=join(root,'publication.json'); await writeJson(input,{requestId:id,items:[draft.publicationItem]});
    await assert.rejects(publish(api,input,{root,origin}),/response lost/);
    assert.equal(await readFile(join(directory,'photos',id+'.png'),'utf8'),'abc');
    const wrongSite=await publish(api,input,{root,origin:'https://other.test'});
    assert.equal(wrongSite.cleanup.cleaned.length,0);
    assert.equal(await readFile(pdfPath,'utf8'),'%PDF-1.7 review');
    // Changed local input prevents any deletion and is explicitly reported.
    await writeFile(pdfPath,'%PDF-changed');
    assert.equal((await publish(api,input,{root,origin})).cleanup.retained.length,1);
    assert.equal(await readFile(join(directory,'evaluation.json'),'utf8'),'Разбор ученика');
    await writeFile(pdfPath,'%PDF-1.7 review');
    const result=await publish(api,input,{root,origin});
    assert.equal(result.cleanup.retained.length,0);
    assert.equal(result.cleanup.cleaned[0].removedFiles,3);
    await assert.rejects(readFile(pdfPath),/ENOENT/);
    await assert.rejects(readFile(join(directory,'evaluation.json')),/ENOENT/);
    assert.equal(JSON.parse(await readFile(join(directory,'receipt.json'),'utf8')).publicationId,id);
    assert.equal((await publish(api,input,{root,origin})).cleanup.cleaned[0].removedFiles,0);
  } finally {await rm(root,{recursive:true,force:true});}
});

test('inline feedback reaches the draft directly and full marks accept an empty deduction list', async () => {
  const root = await mkdtemp(join(tmpdir(), 'reviewer-inline-'));
  const directory = join(root, id, 'job'), origin = 'https://example.test';
  try {
    const source = { id, assignmentId: id, recipientId: id, versionId: id, taskId: id, number: 28, title: 'Кинематика',
      statement: 'Условие', maxPoints: 2, source: null, sourceRevision: 1, locked: false, review: null, publishedRevision: null, photos: [], images: [] };
    const manifestPath = await downloadSolution(async () => source, id, directory, origin);
    const feedbackPath = join(directory, 'feedback.json');
    const feedback = { examDeductions: [], teacherCriteria: [] };
    await writeJson(feedbackPath, feedback);
    const args = { manifestPath, feedbackPath, origin };
    const publication = { id, publishedAt: '2026-12-01T00:00:00Z', items: [{ reviewId: id, reviewRevision: 1, solutionId: id, points: 2 }] };
    const api = async (path, { body }) => {
      if (path === '/reviewer/v1/publications') return publication;
      assert.equal(path, `/reviewer/v1/solutions/${id}/draft`);
      assert.deepEqual(body.feedback, feedback);
      assert.equal(body.reportId, null);
      return { id, revision: 1, sourceRevision: 1, points: 2, reportId: null, authorUserId: id, savedAt: publication.publishedAt };
    };
    await assert.rejects(uploadDraft(api, { ...args, points: 1 }), /за что снижен/);
    const result = await uploadDraft(api, { ...args, points: 2 });
    const input = join(root, 'publication.json');
    await writeJson(input, { requestId: id, items: [result.publicationItem] });
    const published = await publish(api, input, { root, origin });
    assert.equal(published.cleanup.cleaned.length, 1);
    await assert.rejects(readFile(feedbackPath), /ENOENT/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

async function inlineJob(t, { extraFiles = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'reviewer-notes-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = join(root, id, 'job'), origin = 'https://example.test';
  const solution = {
    id, assignmentId: id, recipientId: id, versionId: id, taskId: id, number: 1, title: 'Задача',
    statement: 'Условие', maxPoints: 2, source: null, sourceRevision: 1, locked: false, review: null,
    publishedRevision: null, images: [],
    photos: [{ id, contentType: 'image/png', sizeBytes: 3, sha256: sha256('abc'), downloadPath: `/reviewer/v1/solutions/${id}/photos/${id}?sourceRevision=1` }],
  };
  if (extraFiles) {
    const other = '22222222-2222-4222-8222-222222222222';
    solution.photos.push({ ...solution.photos[0], id: other, downloadPath: `/reviewer/v1/solutions/${id}/photos/${other}?sourceRevision=1` });
    solution.images.push({ name: 'images/chart.png', downloadPath: `/reviewer/v1/solutions/${id}/images/chart.png` });
  }
  const manifestPath = await downloadSolution(async path => path.endsWith(id) ? solution : new Response('abc'), id, directory, origin);
  const feedbackPath = join(directory, 'feedback.json');
  await writeJson(feedbackPath, { examDeductions: [], teacherCriteria: [] });
  const review = { id, revision: 1, sourceRevision: 1, points: 2, reportId: null, authorUserId: id, savedAt: '2026-12-01T00:00:00Z' };
  const publication = { id, publishedAt: review.savedAt, items: [{ reviewId: id, reviewRevision: 1, solutionId: id, points: 2 }] };
  return { root, directory, args: { manifestPath, feedbackPath, points: 2, origin }, review, publication, cleanup: { root, origin } };
}

for (const scenario of ['changed', 'new', 'legacy']) {
  test(`retry after lost draft preserves evaluation notes (${scenario})`, async t => {
    const { root, directory, args, review, publication, cleanup } = await inlineJob(t);
    const existed = scenario !== 'new';
    args.operationPath = join(directory, 'operation.json');
    const notes = join(directory, 'evaluation.json');
    if (existed) await writeFile(notes, 'initial');
    const requests = [];
    const api = async (path, { body }) => {
      if (path.endsWith('/publications')) return publication;
      requests.push(body);
      if (requests.length === 1) throw new Error('response lost');
      return review;
    };
    await assert.rejects(uploadDraft(api, args), /response lost/);
    if (scenario === 'legacy') {
      const operation = JSON.parse(await readFile(args.operationPath));
      delete operation.evaluationHash;
      await writeJson(args.operationPath, operation);
    }
    await writeFile(notes, 'new');
    const draft = await uploadDraft(api, args);
    assert.equal(requests.length, 2);
    assert.deepEqual(requests[1], requests[0]);
    const input = join(root, 'publication.json');
    await writeJson(input, { requestId: id, items: [draft.publicationItem] });
    const result = await publish(api, input, cleanup);
    assert.equal(await readFile(notes, 'utf8'), 'new');
    assert.equal(result.cleanup.retained.length, 1);
    assert.equal(await readFile(join(directory, 'photos', id + '.png'), 'utf8'), 'abc');
    if (existed) await writeFile(notes, 'initial');
    else await unlink(notes);
    assert.equal((await publish(api, input, cleanup)).cleanup.cleaned.length, 1);
    await assert.rejects(readFile(notes), /ENOENT/);
  });
}

for (const option of ['feedbackPath', 'operationPath']) {
  test(`rejects a job receipt used as ${option} before writing a draft`, async t => {
    const { directory, args, review } = await inlineJob(t);
    const reserved = join(directory, 'receipt.json');
    if (option === 'feedbackPath') await rename(args.feedbackPath, reserved);
    let calls = 0;
    const api = async () => { calls++; return review; };
    await assert.rejects(uploadDraft(api, { ...args, [option]: reserved }), /квитанци/);
    assert.equal(calls, 0);
  });
}

test('a local receipt collision retains all work and permits cleanup once resolved', async t => {
  const { root, directory, args, review, publication, cleanup } = await inlineJob(t);
  const draft = await uploadDraft(async () => review, args);
  const input = join(root, 'publication.json');
  await writeJson(input, { requestId: id, items: [draft.publicationItem] });
  const receipt = join(directory, 'receipt.json');
  await writeFile(receipt, 'existing');
  const api = async () => publication;
  const result = await publish(api, input, cleanup);
  assert.ok((await readFile(receipt, 'utf8')) === 'existing');
  assert.equal(result.cleanup.retained.length, 1);
  assert.ok(await readFile(args.feedbackPath));
  await unlink(receipt);
  assert.equal((await publish(api, input, cleanup)).cleanup.cleaned.length, 1);
  const firstReceipt = await readFile(receipt, 'utf8');
  assert.equal((await publish(api, input, cleanup)).cleanup.cleaned[0].removedFiles, 0);
  assert.ok((await readFile(receipt, 'utf8')) === firstReceipt);
});

for (const timing of ['before', 'during']) {
  test(`a file occupying the publication receipt ${timing} the request is never overwritten`, async t => {
    const { root, args, review, publication, cleanup } = await inlineJob(t);
    const draft = await uploadDraft(async () => review, args);
    const input = join(root, 'publication.json');
    await writeJson(input, { requestId: id, items: [draft.publicationItem] });
    const receipt = input + '.receipt.json';
    if (timing === 'before') await writeFile(receipt, 'existing');
    let calls = 0;
    const api = async () => {
      calls++;
      if (timing === 'during') await writeFile(receipt, 'existing');
      return publication;
    };
    await assert.rejects(publish(api, input, cleanup), /квитанци/);
    assert.equal(calls, timing === 'before' ? 0 : 1);
    assert.ok((await readFile(receipt, 'utf8')) === 'existing');
    assert.ok(await readFile(args.feedbackPath));
  });
}

test('a duplicate local photo cannot stand in for a missing second page', async t => {
  const { directory, args, review } = await inlineJob(t, { extraFiles: true });
  const manifest = JSON.parse(await readFile(args.manifestPath));
  await unlink(join(directory, manifest.photos[1].path));
  manifest.photos[1] = manifest.photos[0];
  await writeJson(args.manifestPath, manifest);
  let calls = 0;
  await assert.rejects(uploadDraft(async () => { calls++; return review; }, args), /manifest/);
  assert.equal(calls, 0);
});

test('a symbolic link to the first photo is not a second downloaded file', async t => {
  const { directory, args, review } = await inlineJob(t, { extraFiles: true });
  const manifest = JSON.parse(await readFile(args.manifestPath));
  const second = join(directory, manifest.photos[1].path);
  await unlink(second);
  await symlink(join(directory, manifest.photos[0].path), second);
  let calls = 0;
  await assert.rejects(uploadDraft(async () => { calls++; return review; }, args), /manifest/);
  assert.equal(calls, 0);
});

test('local photo hashes, byte counts and image paths must match the downloaded source', async t => {
  const { directory, args, review } = await inlineJob(t, { extraFiles: true });
  const manifest = JSON.parse(await readFile(args.manifestPath));
  let calls = 0;
  const api = async () => { calls++; return review; };
  const wrongSize = structuredClone(manifest);
  wrongSize.source.photos[0].sizeBytes++;
  await writeJson(args.manifestPath, wrongSize);
  await assert.rejects(uploadDraft(api, args), /manifest/);
  const wrongImage = structuredClone(manifest);
  wrongImage.images[0].path = wrongImage.photos[0].path;
  await writeJson(args.manifestPath, wrongImage);
  await assert.rejects(uploadDraft(api, args), /manifest/);
  await writeFile(join(directory, manifest.photos[0].path), 'def');
  manifest.photos[0].sha256 = sha256('def');
  await writeJson(args.manifestPath, manifest);
  await assert.rejects(uploadDraft(api, args), /manifest/);
  assert.equal(calls, 0);
});

test('cleanup checks the same manifest before deleting files and still resumes after partial cleanup', async t => {
  const { root, directory, args, review, publication, cleanup } = await inlineJob(t, { extraFiles: true });
  const draft = await uploadDraft(async () => review, args);
  const input = join(root, 'publication.json');
  await writeJson(input, { requestId: id, items: [draft.publicationItem] });
  const manifest = JSON.parse(await readFile(args.manifestPath));
  await writeJson(args.manifestPath, { ...manifest, photos: [manifest.photos[0], manifest.photos[0]] });
  const api = async () => publication;
  const result = await publish(api, input, cleanup);
  assert.equal(result.cleanup.retained.length, 1);
  for (const file of [...manifest.photos, ...manifest.images]) assert.ok(await readFile(join(directory, file.path)));
  assert.ok(await readFile(args.feedbackPath));
  await writeJson(args.manifestPath, manifest);
  await unlink(join(directory, manifest.photos[0].path));
  assert.equal((await publish(api, input, cleanup)).cleanup.cleaned[0].removedFiles, 3);
  assert.equal((await publish(api, input, cleanup)).cleanup.cleaned[0].removedFiles, 0);
});

const otherId = '33333333-3333-4333-8333-333333333333';

test('a different publication or selection never produces a receipt or starts cleanup', async t => {
  const { root, args, review, publication, cleanup } = await inlineJob(t);
  const draft = await uploadDraft(async () => review, args);
  const input = join(root, 'publication.json');
  await writeJson(input, { requestId: id, items: [draft.publicationItem] });
  const [item] = publication.items;
  for (const response of [
    { ...publication, id: otherId },
    { ...publication, items: [] },
    { ...publication, items: [{ ...item, reviewRevision: 2 }] },
    { ...publication, items: [{ ...item, reviewId: otherId }] },
    { ...publication, items: [item, { ...item, reviewId: otherId, solutionId: otherId }] },
  ]) {
    await assert.rejects(publish(async () => response, input, cleanup), /квитанци/);
    await assert.rejects(readFile(input + '.receipt.json'), /ENOENT/);
    assert.ok(await readFile(args.feedbackPath));
  }
});

test('publication verifies each review once regardless of order, including a receipt already on disk', async t => {
  const { root, args, review, publication, cleanup } = await inlineJob(t);
  const draft = await uploadDraft(async () => review, args);
  const input = join(root, 'publication.json');
  await writeJson(input, { requestId: id, items: [draft.publicationItem, { ...draft.publicationItem, reviewId: otherId }] });
  const [item] = publication.items;
  const duplicate = { ...publication, items: [item, { ...item, solutionId: otherId }] };
  await writeJson(input + '.receipt.json', duplicate);
  let calls = 0;
  const api = async () => { calls++; return duplicate; };
  await assert.rejects(publish(api, input, cleanup), /квитанци/);
  assert.equal(calls, 0);
  await unlink(input + '.receipt.json');
  await assert.rejects(publish(api, input, cleanup), /квитанци/);
  assert.equal(calls, 1);
  assert.ok(await readFile(args.feedbackPath));
  const reversed = { ...publication, items: [{ ...item, reviewId: otherId, solutionId: otherId }, item] };
  assert.equal((await publish(async () => reversed, input, cleanup)).cleanup.cleaned.length, 1);
  assert.equal((await publish(async () => reversed, input, cleanup)).cleanup.cleaned[0].removedFiles, 0);
});

test('publication status requires the requested UUID and a nonempty batch of distinct reviews and solutions', async t => {
  const { publication } = await inlineJob(t);
  const [item] = publication.items;
  for (const response of [
    { ...publication, id: otherId },
    { ...publication, items: [] },
    { ...publication, items: [item, { ...item, solutionId: otherId }] },
    { ...publication, items: [item, { ...item, reviewId: otherId }] },
  ]) await assert.rejects(publicationStatus(async () => response, id), /квитанци/);
  assert.deepEqual(await publicationStatus(async path => {
    assert.equal(path, `/reviewer/v1/publications/${id}`);
    return publication;
  }, id), publication);
});
