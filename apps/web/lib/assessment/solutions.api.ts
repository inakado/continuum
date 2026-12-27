import type { WriteOwner } from '@/lib/api/write-owner';
import { SolutionAnswersSchema, type SolutionPhotoMutation } from '@continuum/shared';
import { apiRequestParsed } from '@/lib/api/client';

const root = (id: string) => `/assessment-solutions/${id}`;
export const solutionsApi = {
  list: (id: string, owner?: WriteOwner) => apiRequestParsed(root(id), SolutionAnswersSchema, { owner }),
  upload: (owner: WriteOwner, id: string, taskId: string, photoId: string, file: File, input: SolutionPhotoMutation) => {
    const query = new URLSearchParams({ revision: String(input.revision), ...(input.replaceId ? { replaceId: input.replaceId } : {}) });
    return apiRequestParsed(`${root(id)}/items/${taskId}/photos/${photoId}?${query}`, SolutionAnswersSchema, { owner, method: 'PUT', body: file, signal: AbortSignal.timeout(60_000) });
  },
  remove: (owner: WriteOwner, id: string, taskId: string, photoId: string, revision: number) => apiRequestParsed(`${root(id)}/items/${taskId}/photos/${photoId}?revision=${revision}`, SolutionAnswersSchema, { owner, method: 'DELETE', signal: AbortSignal.timeout(20_000) }),
};
