import type { WriteOwner } from '@/lib/api/write-owner';
import { AssessmentBankBulkDeleteSchema, AssessmentBankBulkRestoreSchema, AssessmentBankBulkDeletionSchema, AssessmentBankBulkRestoredSchema, type AssessmentBankBulkDelete, type AssessmentBankBulkRestore } from '@continuum/shared';
import { AssessmentBankDeleteResultSchema, AssessmentBankRestoreResultSchema, AssessmentBankListSchema, AssessmentImportPreviewSchema, AssessmentImportResultSchema, AssessmentTaskViewSchema, AssessmentDuplicateHintsSchema, type AssessmentBankDelete, type AssessmentBankRestore, type AssessmentBankQuery } from '@continuum/shared';
import { apiRequest, apiRequestParsed, ApiError } from '@/lib/api/client';
import { AssessmentBankCorrectionSchema, AssessmentBankCorrectionPreviewSchema, AssessmentCorrectionImpactSchema, type AssessmentBankCorrection } from '@continuum/shared';

const root = '/teacher/assessment-bank';
const base = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000';
const queryString = (query: AssessmentBankQuery) => new URLSearchParams(Object.entries(query).filter(([, value]) => value !== undefined && value !== '').map(([key, value]) => [key, Array.isArray(value) ? JSON.stringify(value) : String(value)])).toString();
async function download(path: string, name: string) {
  const response = await fetch(`${base}${path}`, { credentials: 'include', cache: 'no-store' });
  if (!response.ok) {
    const error: { message?: string } = await response.json().catch(() => ({}));
    throw new ApiError(response.status, error.message || 'Не удалось экспортировать задания.');
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const teacherBankApi = {
  exportTask: (id: string) => download(`${root}/tasks/${id}/export`, 'continuum-task.zip'),
  correctionPreview: (owner: WriteOwner, id: string, input: Pick<AssessmentBankCorrection, 'importId' | 'expectedVersion'>) => apiRequestParsed(`${root}/tasks/${id}/correction-preview`, AssessmentCorrectionImpactSchema, { owner, method: 'POST', body: AssessmentBankCorrectionPreviewSchema.parse(input) }),
  correct: (owner: WriteOwner, id: string, input: AssessmentBankCorrection) => apiRequestParsed(`${root}/tasks/${id}/correct`, AssessmentImportResultSchema, { owner, method: 'POST', body: AssessmentBankCorrectionSchema.parse(input) }),
  removeMany: (owner: WriteOwner, input: AssessmentBankBulkDelete) => apiRequestParsed(`${root}/tasks/bulk-delete`, AssessmentBankBulkDeletionSchema, { owner, method: 'POST', body: AssessmentBankBulkDeleteSchema.parse(input) }),
  restoreMany: (owner: WriteOwner, input: AssessmentBankBulkRestore) => apiRequestParsed(`${root}/tasks/bulk-restore`, AssessmentBankBulkRestoredSchema, { owner, method: 'POST', body: AssessmentBankBulkRestoreSchema.parse(input) }),
  duplicates: (id: string) => apiRequestParsed(`${root}/imports/${id}/duplicates`, AssessmentDuplicateHintsSchema),
  remove: (owner: WriteOwner, id: string, input: AssessmentBankDelete) => apiRequestParsed(`${root}/tasks/${id}`, AssessmentBankDeleteResultSchema, { owner, method: 'DELETE', body: input }),
  restore: (owner: WriteOwner, id: string, input: AssessmentBankRestore) => apiRequestParsed(`${root}/tasks/${id}/restore`, AssessmentBankRestoreResultSchema, { owner, method: 'POST', body: input }),
  list: (query: AssessmentBankQuery, signal?: AbortSignal) => apiRequestParsed(`${root}?${queryString(query)}`, AssessmentBankListSchema, { signal }),
  view: (id: string, version?: number) => apiRequestParsed(`${root}/tasks/${id}${version ? `?version=${version}` : ''}`, AssessmentTaskViewSchema),
  preview: (owner: WriteOwner, file: File) => apiRequestParsed(`${root}/imports/preview`, AssessmentImportPreviewSchema, { owner, method: 'POST', body: file, contentType: 'application/zip' }),
  previewTask: (id: string, stableId: string) => apiRequestParsed(`${root}/imports/${id}/tasks/${encodeURIComponent(stableId)}`, AssessmentTaskViewSchema),
  confirm: (owner: WriteOwner, id: string) => apiRequestParsed(`${root}/imports/${id}/confirm`, AssessmentImportResultSchema, { owner, method: 'POST' }),
  discard: (owner: WriteOwner, id: string) => apiRequest(`${root}/imports/${id}`, { owner, method: 'DELETE' }),
  export: (query: AssessmentBankQuery) => download(`${root}/export?${queryString(query)}`, 'continuum-assessments.zip'),
};
