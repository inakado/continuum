import { z } from 'zod';

export const reviewerPolicy = { keyExpiresIn: null, reportMaxBytes: 20 * 1024 * 1024, publicationMax: 50, pageMax: 100 } as const;
export const ReviewerScopeSchema = z.enum(['read', 'draft:write', 'publish']);
export type ReviewerScope = z.infer<typeof ReviewerScopeSchema>;
const scopes = z.array(ReviewerScopeSchema).min(1).max(3).refine((items) => new Set(items).size === items.length && items.includes('read'), 'Нужно право чтения; повторяющиеся права запрещены.');
const ids = z.array(z.uuid()).max(500).refine((items) => new Set(items).size === items.length, 'Повторяющиеся идентификаторы.');
export const ReviewerKeyCreateSchema = z.strictObject({ name: z.string().trim().min(1).max(80), password: z.string().min(1).max(128), classIds: ids, studentIds: ids }).refine((input) => input.classIds.length + input.studentIds.length > 0, 'Выберите классы или учеников.');
export const ReviewerKeySchema = z.strictObject({ id: z.uuid(), name: z.string(), scopes, classIds: ids, studentIds: ids, createdAt: z.iso.datetime(), expiresAt: z.iso.datetime().nullable(), lastUsedAt: z.iso.datetime().nullable(), revokedAt: z.iso.datetime().nullable() });
export const ReviewerKeysSchema = z.array(ReviewerKeySchema);
export const ReviewerKeyCreatedSchema = z.strictObject({ key: z.string().min(16), entry: ReviewerKeySchema });
export const ReviewerTargetsSchema = z.strictObject({ classes: z.array(z.strictObject({ id: z.uuid(), title: z.string(), academicYear: z.number().int(), isArchived: z.boolean() })), students: z.array(z.strictObject({ id: z.uuid(), name: z.string(), login: z.string(), classId: z.uuid().nullable() })) });
export const ReviewerAssignmentSchema = z.strictObject({ id: z.uuid(), versionId: z.uuid(), title: z.string(), version: z.number().int(), classTitle: z.string(), academicYear: z.number().int(), canPublish: z.boolean(), owner: z.boolean() });
export const ReviewerAssignmentsSchema = z.array(ReviewerAssignmentSchema);
export const ReviewerMeSchema = z.strictObject({ userId: z.uuid(), login: z.string(), keyId: z.uuid(), expiresAt: z.iso.datetime().nullable(), scopes, classIds: ids, studentIds: ids });
export const ReviewerListQuerySchema = z.strictObject({ query: z.string().trim().max(160).optional(), cursor: z.uuid().optional(), limit: z.coerce.number().int().min(1).max(100).default(50), state: z.enum(['unreviewed', 'draft', 'stale', 'published']).optional() });
export const ReviewerReportCreateSchema = z.strictObject({ solutionId: z.uuid(), sourceRevision: z.number().int().positive() });
export const ReviewerReportSchema = z.strictObject({ id: z.uuid(), solutionId: z.uuid(), sourceRevision: z.number().int(), ready: z.boolean(), sha256: z.string().nullable(), sizeBytes: z.number().int().nullable() });
const feedbackLine = z.string().trim().min(1).max(600);
export const ReviewFeedbackSchema = z.strictObject({
  examDeductions: z.array(feedbackLine).max(10),
  teacherCriteria: z.array(z.strictObject({ text: feedbackLine, met: z.boolean() })).max(10),
});
export type ReviewFeedback = z.infer<typeof ReviewFeedbackSchema>;

export function deductionError(points: number | null, maxPoints: number, feedback?: ReviewFeedback) {
  if (points === null || !feedback) return;
  if (points === maxPoints && feedback.examDeductions.length) return 'При полном балле оставьте список оснований для снижения пустым.';
  if (points < maxPoints && !feedback.examDeductions.length) return 'Укажите, за что снижен балл ЕГЭ.';
}

export const ReviewerDraftSchema = z.strictObject({ requestId: z.uuid(), sourceRevision: z.number().int().positive(), expectedReviewRevision: z.number().int().nonnegative(), points: z.number().int().min(0).nullable(), reportId: z.uuid().nullable(), feedback: ReviewFeedbackSchema.optional() }).refine(value => !(value.reportId && value.feedback), "Выберите один формат разбора.");
export const ReviewerReviewSchema = z.strictObject({ id: z.uuid(), revision: z.number().int().positive(), sourceRevision: z.number().int(), points: z.number().int().nullable(), reportId: z.uuid().nullable(), authorUserId: z.uuid(), savedAt: z.iso.datetime() });
export const ReviewerSolutionSummarySchema = z.strictObject({ id: z.uuid(), recipientId: z.uuid(), taskId: z.uuid(), studentName: z.string(), title: z.string(), sourceRevision: z.number().int(), photoCount: z.number().int(), state: z.enum(['unreviewed', 'draft', 'stale', 'published']), review: ReviewerReviewSchema.nullable(), publishedRevision: z.number().int().nullable() });
export const ReviewerSolutionsPageSchema = z.strictObject({ items: z.array(ReviewerSolutionSummarySchema), nextCursor: z.uuid().nullable() });
export const ReviewerAssignmentsPageSchema = z.strictObject({ items: ReviewerAssignmentsSchema, nextCursor: z.uuid().nullable() });
export const ReviewerSolutionSchema = z.strictObject({ id: z.uuid(), assignmentId: z.uuid(), recipientId: z.uuid(), versionId: z.uuid(), taskId: z.uuid(), number: z.number().int(), title: z.string(), statement: z.string(), maxPoints: z.number().int(), source: z.string().nullable(), sourceRevision: z.number().int(), locked: z.boolean(), review: ReviewerReviewSchema.nullable(), publishedRevision: z.number().int().nullable(), photos: z.array(z.strictObject({ id: z.uuid(), contentType: z.string(), sizeBytes: z.number().int(), sha256: z.string(), downloadPath: z.string() })), images: z.array(z.strictObject({ name: z.string(), downloadPath: z.string() })) });
export const ReviewerPublicationSchema = z.strictObject({ requestId: z.uuid(), items: z.array(z.strictObject({ reviewId: z.uuid(), reviewRevision: z.number().int().positive(), sourceRevision: z.number().int().positive(), expectedPublishedRevision: z.number().int().nullable() })).min(1).max(reviewerPolicy.publicationMax) }).refine((input) => new Set(input.items.map((item) => item.reviewId)).size === input.items.length, 'Повторяющиеся рецензии.');
export const ReviewerPublicationResultSchema = z.strictObject({ id: z.uuid(), publishedAt: z.iso.datetime(), items: z.array(z.strictObject({ reviewId: z.uuid(), reviewRevision: z.number().int(), solutionId: z.uuid(), points: z.number().int() })) });
export type ReviewerKeyCreate = z.infer<typeof ReviewerKeyCreateSchema>;
export type ReviewerKey = z.infer<typeof ReviewerKeySchema>;
export type ReviewerTargets = z.infer<typeof ReviewerTargetsSchema>;
export type ReviewerAssignment = z.infer<typeof ReviewerAssignmentSchema>;
export type ReviewerListQuery = z.infer<typeof ReviewerListQuerySchema>;
export type ReviewerDraft = z.infer<typeof ReviewerDraftSchema>;
export type ReviewerReportCreate = z.infer<typeof ReviewerReportCreateSchema>;
export type ReviewerPublication = z.infer<typeof ReviewerPublicationSchema>;
export type ReviewerSolution = z.infer<typeof ReviewerSolutionSchema>;
