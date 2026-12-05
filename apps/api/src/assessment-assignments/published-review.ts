import type { Prisma } from '@prisma/client';

import { ReviewFeedbackSchema } from '@continuum/shared';

export function hasPublishedContent(answer: { id: string; revision: number }, version: {
  points: number | null; sourceRevision: number; feedback: Prisma.JsonValue;
  report: { confirmedAt: Date | null; solutionId: string; sourceRevision: number } | null;
}) {
  return version.points !== null && version.sourceRevision === answer.revision &&
    (version.feedback != null || Boolean(version.report?.confirmedAt && version.report.solutionId === answer.id && version.report.sourceRevision === answer.revision));
}

const versionFields = { revision: true, sourceRevision: true, points: true, feedback: true,
  report: { select: { confirmedAt: true, solutionId: true, sourceRevision: true, objectKey: true } },
} satisfies Prisma.AssessmentReviewVersionSelect;

export const reviewSelection = { select: { publishedRevision: true, versions: { select: versionFields } } } as const;
type Answer = Prisma.AssessmentSolutionAnswerGetPayload<{
  select: { id: true; revision: true; review: typeof reviewSelection };
}>;

export function publishedReview(answer: Answer | null | undefined) {
  const review = answer?.review;
  if (!answer || review?.publishedRevision == null) return null;
  const version = review.versions.find(entry => entry.revision === review.publishedRevision);
  if (!version || version.points === null || !hasPublishedContent(answer, version)) return null;
  return { revision: version.revision, points: version.points, report: version.report, feedback: version.feedback == null ? undefined : ReviewFeedbackSchema.parse(version.feedback) };
}

export async function readPublishedReview(db: Prisma.TransactionClient, recipientId: string, taskId: string) {
  const answer = await db.assessmentSolutionAnswer.findUnique({ where: { recipientId_taskId: { recipientId, taskId } },
    select: { id: true, revision: true, review: reviewSelection },
  });
  return publishedReview(answer);
}
