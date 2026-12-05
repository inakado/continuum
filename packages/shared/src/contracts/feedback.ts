import { z } from 'zod';

export const feedbackCategories = ['Условие задачи', 'Теория', 'Опечатка', 'Интерфейс', 'Работа сайта', 'Другое'] as const;
export const FeedbackCategorySchema = z.enum(feedbackCategories);
export const FeedbackImageSchema = z.string().max(1_500_000).regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/).nullable();
export const FeedbackInputSchema = z.object({
  id: z.uuid(), category: FeedbackCategorySchema, context: z.string().trim().min(1).max(300),
  comment: z.string().trim().min(1).max(2500), image: FeedbackImageSchema,
}).strict();
export const FeedbackChangeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('read') }),
  z.object({ action: z.literal('complete') }),
  z.object({ action: z.literal('classify'), category: FeedbackCategorySchema }),
]);
export const FeedbackSummarySchema = FeedbackInputSchema.omit({ image: true }).extend({
  created: z.number(), student: z.string(), status: z.enum(['Новое', 'Прочитано', 'Выполнено']),
});
export type FeedbackSummary = z.infer<typeof FeedbackSummarySchema>;
export type FeedbackInput = z.infer<typeof FeedbackInputSchema>;
export type FeedbackChange = z.infer<typeof FeedbackChangeSchema>;
