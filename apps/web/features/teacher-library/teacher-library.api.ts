import type { WriteOwner } from '@/lib/api/write-owner';
import {
  LessonSummarySchema,
  LessonArtifactSchema,
  LessonArtifactViewResultSchema,
  InteractiveLessonDocumentSchema,
  LibrarySectionSchema,
  PublicationResultSchema,
  TeacherLessonDetailSchema,
  TeacherLibrarySchema,
  type LessonArtifactType,
  type CreateLessonInput,
  type CreateSectionInput,
  SectionDeletionPreviewSchema, type DeleteLibrarySectionInput,
  DeleteLibraryResultSchema,
  LibraryOrderResultSchema,
  type ReorderLibraryInput,
  type ReorderSectionsInput,
} from "@continuum/shared";
import { apiRequestParsed } from "@/lib/api/client";

type ArtifactUpload = {
  lessonId: string;
  type: LessonArtifactType;
  file: File;
};

const normalizedContentType = (type: LessonArtifactType, file: File) => {
  if (file.type) return file.type;
  return type === "interactive" ? "application/zip" : "application/pdf";
};

export const teacherLibraryApi = {
  reorderSections: (owner: WriteOwner, input: ReorderSectionsInput) => apiRequestParsed('/teacher/library/sections/order', LibraryOrderResultSchema, { owner, method: 'PUT', body: input }),
  reorderLessons: (owner: WriteOwner, sectionId: string, input: ReorderLibraryInput) => apiRequestParsed(`/teacher/library/sections/${sectionId}/lessons/order`, LibraryOrderResultSchema, { owner, method: 'PUT', body: input }),
  getSectionPreview: (id: string, signal: AbortSignal) =>
    apiRequestParsed(`/teacher/library/sections/${id}/deletion-preview`, SectionDeletionPreviewSchema, { signal }),
  delete: (owner: WriteOwner, input: LibraryDeletion) => apiRequestParsed(
    input.kind === 'section' ? `/teacher/library/sections/${input.id}` : input.kind === 'lesson' ? `/teacher/library/lessons/${input.id}` : `/teacher/library/lessons/${input.id}/artifacts/${input.kind}`,
    DeleteLibraryResultSchema, {
      owner,
      method: 'DELETE',
      body: input.kind === 'section'
        ? { expectedIds: input.expectedIds, expectedRevision: input.expectedRevision }
        : { expectedIds: input.expectedIds },
    },
  ),
  getLibrary: (signal?: AbortSignal) => apiRequestParsed("/teacher/library", TeacherLibrarySchema, { signal }),
  getLesson: (lessonId: string, signal?: AbortSignal) =>
    apiRequestParsed(`/teacher/library/lessons/${lessonId}`, TeacherLessonDetailSchema, { signal }),
  createSection: (owner: WriteOwner, input: CreateSectionInput) =>
    apiRequestParsed("/teacher/library/sections", LibrarySectionSchema, {
      owner,
      method: "POST",
      body: input,
    }),
  createLesson: (owner: WriteOwner, input: CreateLessonInput) =>
    apiRequestParsed("/teacher/library/lessons", LessonSummarySchema, {
      owner,
      method: "POST",
      body: input,
    }),
  updateSection: (owner: WriteOwner, sectionId: string, title: string) =>
    apiRequestParsed(`/teacher/library/sections/${sectionId}`, LibrarySectionSchema, {
      owner,
      method: "PATCH",
      body: { title },
    }),
  updateLesson: (owner: WriteOwner, lessonId: string, title: string) =>
    apiRequestParsed(`/teacher/library/lessons/${lessonId}`, LessonSummarySchema, {
      owner,
      method: "PATCH",
      body: { title },
    }),
  publishSection: (owner: WriteOwner, sectionId: string) =>
    apiRequestParsed(
      `/teacher/library/sections/${sectionId}/publish`,
      PublicationResultSchema,
      { owner, method: "PATCH" },
    ),
  publishLesson: (owner: WriteOwner, lessonId: string) =>
    apiRequestParsed(
      `/teacher/library/lessons/${lessonId}/publish`,
      PublicationResultSchema,
      { owner, method: "PATCH" },
    ),
  uploadArtifact: async (owner: WriteOwner, { lessonId, type, file }: ArtifactUpload) => {
    const contentType = normalizedContentType(type, file);
    const query = new URLSearchParams({
      type,
      filename: file.name,
      sizeBytes: String(file.size),
    });
    return apiRequestParsed(
      `/teacher/library/lessons/${lessonId}/artifacts/upload?${query}`,
      LessonArtifactSchema,
      { owner, method: "PUT", body: file, contentType },
    );
  },
  getArtifactView: (artifactId: string) =>
    apiRequestParsed(
      `/teacher/library/artifacts/${artifactId}/view`,
      LessonArtifactViewResultSchema,
    ),
  getInteractiveArtifact: (artifactId: string, signal?: AbortSignal) =>
    apiRequestParsed(`/teacher/library/artifacts/${artifactId}/interactive`, InteractiveLessonDocumentSchema, { signal }),
};

export type LibraryDeletion =
  | ({ kind: 'section'; id: string } & DeleteLibrarySectionInput)
  | { kind: 'lesson' | 'pdf' | 'tasks_pdf'; id: string; expectedIds: string[] };
