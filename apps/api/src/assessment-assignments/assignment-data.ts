import { createHash } from 'node:crypto';
import { z } from 'zod';
import { studentAnswerKey } from './student-answer-keys';
import { gradeAssessmentAnswer } from '../common/assessment-grading';
import { AssessmentAnswerSchema, assessmentMarkdownImages, parseAssessmentMarkdown, type PublicAssessmentItem } from '@continuum/shared';
import type { AssessmentRecipient, Prisma } from '@prisma/client';
import type { WorkSnapshotSchema } from '../assessment-works/assessment-works-read.service';

export const answersSchema = z.record(z.uuid(), AssessmentAnswerSchema);
export const inputHash = (input: object) => createHash('sha256').update(JSON.stringify(input)).digest('hex');
export const json = (input: object): Prisma.InputJsonValue => JSON.parse(JSON.stringify(input)) as Prisma.InputJsonValue;
export const attemptStatus = (row: { startedAt: Date | null; completedAt: Date | null }) => row.completedAt ? 'completed' as const : row.startedAt ? 'in_progress' as const : 'not_started' as const;
// A full answer and a zero can have the same total as two partial answers.
export function verifiedTaskResults(
  row: Pick<AssessmentRecipient, 'points' | 'correctCount' | 'incorrectCount'>,
  automatic: WorkSnapshot['items'],
  answers: z.infer<typeof answersSchema>,
) {
  let total = 0;
  let full = 0;
  let incorrect = 0;
  const scores: Record<string, { points: number; maxPoints: number }> = {};
  for (const { taskId, data: { task } } of automatic) {
    const points = gradeAssessmentAnswer(task, answers[taskId] ?? null);
    total += points;
    if (points === task.maxPoints) full++;
    if (points === 0) incorrect++;
    scores[taskId] = { points, maxPoints: task.maxPoints };
  }
  return total === row.points && full === row.correctCount && incorrect === row.incorrectCount ? scores : undefined;
}

export function attemptState(row: Pick<AssessmentRecipient, 'revision' | 'startedAt' | 'completedAt' | 'answeredCount' | 'correctCount' | 'incorrectCount' | 'points'> & { answers?: Prisma.JsonValue }, snapshot: WorkSnapshot) {
  const automatic = snapshot.items.filter((item) => item.data.task.type !== 'extended');
  const answers = row.completedAt && row.answers !== undefined ? answersSchema.parse(row.answers) : undefined;
  const taskResults = answers ? verifiedTaskResults(row, automatic, answers) : undefined;
  const answerKeys = answers ? Object.fromEntries(automatic.flatMap(item => { const key = studentAnswerKey(item.data.task); return key ? [[item.taskId, key]] : []; })) : undefined;
  return { ...(taskResults ? { taskResults } : {}), ...(answerKeys ? { answerKeys } : {}),
    revision: row.revision, status: attemptStatus(row), answeredCount: row.answeredCount,
    startedAt: row.startedAt?.toISOString() ?? null, completedAt: row.completedAt?.toISOString() ?? null,
    result: row.completedAt ? { correctCount: row.correctCount!, incorrectCount: row.incorrectCount!, partialCount: automatic.length - row.correctCount! - row.incorrectCount!, points: row.points!, maxPoints: automatic.reduce((sum, item) => sum + item.data.task.maxPoints, 0) } : null };
}
export type WorkSnapshot = z.infer<typeof WorkSnapshotSchema>;
type WorkItem = WorkSnapshot['items'][number] & { presentationVersion?: number };

export function markdownImages(item: WorkItem, fragments: string[]) {
  if (!item.data.images.length) return [];
  const paths = new Set(fragments.flatMap(text => assessmentMarkdownImages(parseAssessmentMarkdown(text))));
  return item.data.images.filter(image => paths.has(image.path));
}

export function statementImages(item: WorkItem) {
  const { task, statement } = item.data;
  return markdownImages(item, [statement,
    ...('options' in task ? task.options.map(option => option.content) : []),
    ...('rows' in task ? task.rows.map(row => row.content) : []),
  ]);
}

export function studentImageUrls(recipientId: string, item: WorkItem, images: WorkItem['data']['images']) {
  return Object.fromEntries(images.map(image => [image.path,
    `/student/assessment-works/${recipientId}/items/${item.taskId}/images/${encodeURIComponent(image.path.slice('images/'.length))}?presentation=${item.presentationVersion ?? item.version}`,
  ]));
}

export function publicItem(recipientId: string, item: WorkItem): PublicAssessmentItem {
  const task = item.data.task;
  const base = { id: item.taskId, title: task.title, maxPoints: task.maxPoints, statement: item.data.statement,
    images: studentImageUrls(recipientId, item, statementImages(item)) };
  switch (task.type) {
    case 'short_number': return { ...base, type: task.type, ...(task.unit ? { unit: task.unit } : {}) };
    case 'short_text': case 'extended': return { ...base, type: task.type };
    case 'single_choice': case 'multiple_choice': return { ...base, type: task.type, options: task.options };
    case 'matching': return { ...base, type: task.type, rows: task.rows, options: task.options };
  }
}
