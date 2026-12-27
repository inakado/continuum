"use client";

import { useQuery } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/client";
import { studentLibraryQueryKeys } from "@/lib/query/keys";
import { studentLibraryApi } from "./student-library.api";

// A refetch error normally retains the last successful data. Replace it on an
// explicit refusal so a later network error cannot bring the old content back.
async function readAvailable<T>(request: Promise<T>) {
  try { return await request; }
  catch (error) {
    if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return null;
    throw error;
  }
}

export const useStudentLibrary = () =>
  useQuery({
    queryKey: studentLibraryQueryKeys.all(),
    queryFn: () => readAvailable(studentLibraryApi.getLibrary()),
  });

export const useStudentLesson = (lessonId: string) =>
  useQuery({
    queryKey: studentLibraryQueryKeys.lesson(lessonId),
    queryFn: () => readAvailable(studentLibraryApi.getLesson(lessonId)),
    enabled: lessonId.length > 0,
  });

export const useStudentInteractiveArtifact = (artifactId: string | undefined, actorId: string | undefined) =>
  useQuery({
    queryKey: studentLibraryQueryKeys.interactiveArtifact(actorId ?? "", artifactId ?? ""),
    queryFn: async ({ signal }) => {
      const document = await readAvailable(studentLibraryApi.getInteractiveArtifact(artifactId ?? "", signal));
      return document?.artifactId === artifactId ? document : null;
    },
    enabled: Boolean(artifactId && actorId),
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
