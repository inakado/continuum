import { QueryClient, QueryClientProvider, type QueryKey } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { InteractiveLessonDocument, LessonDetail, StudentLibrary } from '@continuum/shared';
import { ApiError } from '@/lib/api/client';
import { studentLibraryQueryKeys } from '@/lib/query/keys';
import StudentInteractiveLessonScreen from './StudentInteractiveLessonScreen';
import StudentLessonScreen from './StudentLessonScreen';
import StudentLibraryScreen from './StudentLibraryScreen';
import { studentLibraryApi } from './student-library.api';

vi.mock('@/components/ContinuumHeader', () => ({ default: () => null }));
vi.mock('@/features/student-works/StudentWorksShell', () => ({ StudentChrome: () => null }));
vi.mock('@/features/auth/useAuthSession', () => ({ useAuthSession: () => ({ data: { user: { id: 'student' } } }) }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('grade=grade_7') }));
vi.mock('./student-library.api');

const lecture: InteractiveLessonDocument = {
  artifactId: 'interactive', html: '<html><body>Демонстрация</body></html>',
  manifest: { schemaVersion: 1, lessonId: 'kin-01', title: 'Интерактивная кинематика', entrypoint: 'lesson.html',
    contentSha256: 'a'.repeat(64), sections: [{ id: 'intro', title: 'Введение' }], questions: [] },
};
const lesson: LessonDetail = {
  id: 'lesson', title: 'Движение', description: null, status: 'published', sortOrder: 0,
  formats: { pdf: false, tasks: false, interactive: true },
  section: { id: 'section', gradeBand: 'grade_7', title: 'Кинематика' },
  artifacts: [{ id: lecture.artifactId, type: 'interactive', version: 1, filename: 'demo.zip',
    contentType: 'application/zip', sizeBytes: 50, status: 'published', isActive: true, publishedAt: null }],
};
const catalog: StudentLibrary = { gradeBands: [{ code: lesson.section.gradeBand, sections: [{
  ...lesson.section, description: null, status: 'published', sortOrder: 0, lessons: [lesson],
}] }] };
const getLibrary = vi.mocked(studentLibraryApi.getLibrary);
const getLesson = vi.mocked(studentLibraryApi.getLesson);
const getDocument = vi.mocked(studentLibraryApi.getInteractiveArtifact);
const lessonKey = studentLibraryQueryKeys.lesson(lesson.id);
const documentKey = studentLibraryQueryKeys.interactiveArtifact('student', lecture.artifactId);

beforeEach(() => {
  vi.resetAllMocks();
  getLibrary.mockResolvedValue(catalog);
  getLesson.mockResolvedValue(lesson);
  getDocument.mockResolvedValue(lecture);
});
function show(view: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
  render(<QueryClientProvider client={client}>{view}</QueryClientProvider>);
  return (queryKey: QueryKey) => act(async () => { await client.refetchQueries({ queryKey, exact: true }); });
}

it.each([401, 403, 404])('unmounts the open iframe on document refusal %i until a successful read', async status => {
  const refresh = show(<StudentInteractiveLessonScreen lessonId={lesson.id} />);
  const frame = await screen.findByTitle(lecture.manifest.title);
  getDocument.mockRejectedValueOnce(new ApiError(status, 'Недоступно'));
  await refresh(documentKey);
  await waitFor(() => expect(frame).not.toBeInTheDocument());
  expect(screen.getByRole('alert')).toHaveTextContent('недоступна');
  expect(screen.getByRole('link', { name: 'К материалам занятия' })).toBeVisible();
  getDocument.mockRejectedValueOnce(new TypeError('Нет сети'));
  await refresh(documentKey);
  expect(screen.queryByTitle(lecture.manifest.title)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByTitle(lecture.manifest.title)).toBeVisible();
});

it('unmounts the iframe when access to the parent lesson is withdrawn', async () => {
  const refresh = show(<StudentInteractiveLessonScreen lessonId={lesson.id} />);
  const frame = await screen.findByTitle(lecture.manifest.title);
  getLesson.mockRejectedValueOnce(new ApiError(404, 'Недоступно'));
  await refresh(lessonKey);
  await waitFor(() => expect(frame).not.toBeInTheDocument());
  expect(screen.getByRole('alert')).toHaveTextContent('недоступна');
  expect(getDocument).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByTitle(lecture.manifest.title)).toBeVisible();
});

it('offers retry if the document no longer matches the selected artifact', async () => {
  getDocument.mockResolvedValueOnce({ ...lecture, artifactId: 'previous' });
  show(<StudentInteractiveLessonScreen lessonId={lesson.id} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('недоступна');
  expect(screen.queryByTitle(lecture.manifest.title)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByTitle(lecture.manifest.title)).toBeVisible();
});

it('hides the old lesson and its file list after a denied refresh but keeps the way back', async () => {
  const refresh = show(<StudentLessonScreen lessonId={lesson.id} />);
  await screen.findByRole('heading', { name: lesson.title });
  getLesson.mockRejectedValueOnce(new ApiError(404, 'Недоступно'));
  await refresh(lessonKey);
  await screen.findByRole('alert');
  expect(screen.queryByRole('heading', { name: lesson.title })).toBeNull();
  expect(screen.queryByText('demo.zip')).toBeNull();
  expect(screen.getByRole('link', { name: 'К материалам' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByRole('heading', { name: lesson.title })).toBeVisible();
});

it('hides denied catalog rows and shows them again after a successful retry', async () => {
  const refresh = show(<StudentLibraryScreen />);
  await screen.findByRole('link', { name: /Движение/ });
  getLibrary.mockRejectedValueOnce(new ApiError(403, 'Недоступно'));
  await refresh(studentLibraryQueryKeys.all());
  await screen.findByRole('alert');
  expect(screen.queryByRole('link', { name: /Движение/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByRole('link', { name: /Движение/ })).toBeVisible();
});

it('keeps the same iframe on temporary network or server errors', async () => {
  const refresh = show(<StudentInteractiveLessonScreen lessonId={lesson.id} />);
  const frame = await screen.findByTitle(lecture.manifest.title);
  getLesson.mockRejectedValueOnce(new TypeError('Нет сети'));
  await refresh(lessonKey);
  getDocument.mockRejectedValueOnce(new ApiError(503, 'Недоступно'));
  await refresh(documentKey);
  expect(screen.getByTitle(lecture.manifest.title)).toBe(frame);
});

it('replaces the catalog with the normal empty state after the last grade grant is removed', async () => {
  const refresh = show(<StudentLibraryScreen />);
  await screen.findByRole('link', { name: /Движение/ });
  getLibrary.mockResolvedValueOnce({ gradeBands: [] });
  await refresh(studentLibraryQueryKeys.all());
  expect(await screen.findByText('Материалы этого класса недоступны')).toBeVisible();
  expect(screen.queryByRole('link', { name: /Движение/ })).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
});
