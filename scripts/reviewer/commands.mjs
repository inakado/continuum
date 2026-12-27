import { readFile, stat } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { deductionError, ReviewFeedbackSchema, ReviewerDraftSchema, ReviewerReviewSchema, ReviewerReportSchema, ReviewerPublicationSchema, ReviewerPublicationResultSchema, reviewerPolicy } from '../../packages/shared/src/contracts/reviewer.ts';
import { loadManifest, privateWorkspace, readJson, saveOperation, sha256, uuid, writeJson } from './client.mjs';

import { cleanupPublished } from './cleanup-reviewed.mjs';
import { checkReceipt, writeReceipt } from './receipts.mjs';

function localDraftPath(directory, value) {
  const path = relative(directory, value);
  if (!path || path.startsWith('..') || path.startsWith('/')) throw new Error('Разбор и операция должны находиться в папке source.json.');
  if (path.toLowerCase() === 'receipt.json') throw new Error('Имя receipt.json зарезервировано для квитанции публикации.');
  return path;
}

export async function uploadDraft(api, { manifestPath, pdfPath, feedbackPath, points, origin, apiPrefix = '/api', operationPath }) {
  await privateWorkspace(dirname(manifestPath));
  const source = await loadManifest(manifestPath, origin, apiPrefix);
  if (points !== null && (!Number.isSafeInteger(points) || points < 0 || points > source.maxPoints)) throw new Error('Баллы должны быть целым числом от 0 до максимума либо null.');
  if (Boolean(feedbackPath) === Boolean(pdfPath)) throw new Error('Укажите один файл разбора.');
  const contentPath = feedbackPath ?? pdfPath;
  const localContent = localDraftPath(dirname(manifestPath), contentPath);
  const info = await stat(contentPath);
  if (!info.isFile() || info.size > (feedbackPath ? 128 * 1024 : reviewerPolicy.reportMaxBytes)) throw new Error('Файл разбора превышает допустимый размер.');
  const bytes = await readFile(contentPath);
  const feedback = feedbackPath ? ReviewFeedbackSchema.parse(JSON.parse(bytes.toString('utf8'))) : undefined;
  const reason = deductionError(points, source.maxPoints, feedback);
  if (reason) throw new Error(reason);
  if (!feedback && (bytes.length < 8 || bytes.subarray(0, 5).toString() !== '%PDF-')) throw new Error('Файл не является PDF.');
  const input = { origin, apiPrefix, solutionId: source.id, sourceRevision: source.sourceRevision, expectedReviewRevision: source.review?.revision ?? 0, points, sha256: sha256(bytes), ...(feedback ? { format: 'inline' } : {}) };
  const path = operationPath ?? join(dirname(manifestPath), `draft-${sha256(JSON.stringify(input)).slice(0, 20)}.json`);
  const localOperation = localDraftPath(dirname(manifestPath), path);
  const markerPath = join(dirname(manifestPath), 'managed.json');
  const marker = await readJson(markerPath);
  if (marker.owner !== 'continuum-reviewer-pilot-v1' || marker.solutionId !== source.id || marker.sourceRevision !== source.sourceRevision) throw new Error('Нужна управляемая папка download.');
  const evaluationPath = join(dirname(manifestPath), 'evaluation.json');
  const evaluationHash = await readFile(evaluationPath).then(sha256).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
  const operation = await saveOperation(path, input, evaluationHash);
  // Older clients kept the first snapshot only in the marker. Never adopt newer notes on retry.
  if (!Object.hasOwn(operation, 'evaluationHash')) {
    operation.evaluationHash = marker.operation === localOperation ? marker.evaluationHash ?? null : null;
  }
  await writeJson(markerPath, { ...marker, operation: localOperation, pdf: feedback ? undefined : localContent, feedback: feedback ? localContent : undefined, evaluationHash: operation.evaluationHash });
  // Persist UUIDs before *any* request. Repeating the command replays identical writes.
  if (!feedback) {
    await api(`/reviewer/v1/reports/${operation.reportId}`, { method: 'PUT', body: { solutionId: source.id, sourceRevision: source.sourceRevision } });
    const report = ReviewerReportSchema.parse(await api(`/reviewer/v1/reports/${operation.reportId}/file`, { method: 'PUT', body: bytes, contentType: 'application/pdf' }));
    if (!report.ready || report.sha256 !== input.sha256 || report.sizeBytes !== bytes.length) throw new Error('Сервер не подтвердил целостность PDF. Повторите эту же команду.');
  }
  const body = ReviewerDraftSchema.parse({ requestId: operation.requestId, sourceRevision: source.sourceRevision, expectedReviewRevision: input.expectedReviewRevision, points, reportId: feedback ? null : operation.reportId, feedback });
  const review = ReviewerReviewSchema.parse(await api(`/reviewer/v1/solutions/${source.id}/draft`, { method: 'PUT', body }));
  const publicationItem = { reviewId: review.id, reviewRevision: review.revision, sourceRevision: review.sourceRevision, expectedPublishedRevision: source.publishedRevision };
  await writeJson(path, { ...operation, review, publicationItem });
  return { operationPath: path, review, publicationItem };
}

function matchesPublication(result, { requestId, items }) {
  if (result.id !== requestId || !result.items.length || result.items.length > reviewerPolicy.publicationMax) return false;
  const revisions = new Map(result.items.map(item => [item.reviewId, item.reviewRevision]));
  const solutions = new Set(result.items.map(item => item.solutionId));
  if (revisions.size !== result.items.length || solutions.size !== result.items.length) return false;
  // A status lookup has only the request ID. A publish also has the exact selection.
  return !items || (items.length === revisions.size && items.every(item => revisions.get(item.reviewId) === item.reviewRevision));
}

function confirmedPublication(value, input) {
  const result = ReviewerPublicationResultSchema.parse(value);
  if (!matchesPublication(result, input)) throw new Error(`Данные квитанции не совпадают с запросом. Файлы сохранены. Проверьте результат через publish --request ${input.requestId}.`);
  return result;
}

export async function publish(api, path, cleanup) {
  const input = ReviewerPublicationSchema.parse(await readJson(path));
  const receiptPath = `${path}.receipt.json`;
  await checkReceipt(receiptPath, previous => ReviewerPublicationResultSchema.safeParse(previous).success && matchesPublication(previous, input));
  // No implicit selection, no "publish all", no automatic refresh of stale revisions.
  const result = confirmedPublication(await api('/reviewer/v1/publications', { method: 'POST', body: input }), input);
  try {
    await writeReceipt(receiptPath, result);
  } catch {
    throw new Error(`Публикация подтверждена, но сохранить квитанцию не удалось. Файлы сохранены. Проверьте результат через publish --request ${input.requestId}.`);
  }
  if (cleanup) return { ...result, cleanup: await cleanupPublished({ ...cleanup, publication: result }) };
  return result;
}

export async function publicationStatus(api, id) {
  return confirmedPublication(await api(`/reviewer/v1/publications/${uuid(id)}`), { requestId: id });
}
