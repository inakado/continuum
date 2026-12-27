import { SessionHidden } from '@/components/ui/SessionPortal';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import type { AssignmentPrepare } from '@continuum/shared';
import { ApiError } from '@/lib/api/client';
import AssignmentForm from './AssignmentForm';
import { teacherAssignmentsApi } from './teacher-assignments.api';
import { teacherWorkQueryKeys } from '@/lib/query/keys';

vi.mock('./teacher-assignments.api', () => ({ teacherAssignmentsApi: { assign: vi.fn() } }));
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const data: AssignmentPrepare = {
  work: { id: id(1), title: 'МКТ', gradeBand: 'grade_10_11', taskCount: 6, maxPoints: 9, revision: 2 },
  selection: { kind: 'draft', expectedRevision: 2 }, versions: [],
  classes: [2, 3].map((n) => ({ id: id(n), title: `11${n === 2 ? 'А' : 'Б'}`, grade: 11, academicYear: 2026, assignmentId: null, rosterHash: 'a'.repeat(64), students: [{ id: id(n + 10), name: `Ученик ${n}`, login: `student${n}`, isActive: true, alreadyAssigned: false }] })),
};
afterEach(() => { cleanup(); vi.mocked(teacherAssignmentsApi.assign).mockReset(); });
it.each([0, 401, 403, 408, 429, 503, 409])('preserves the request on temporary refusal, reloads on conflict (%s)', async (status) => {
  const assign = vi.mocked(teacherAssignmentsApi.assign).mockRejectedValueOnce(new ApiError(status, 'Ответ не получен'))
    .mockResolvedValueOnce({ versionId: id(20), versionNumber: 1, addedCount: 1 });
  const assigned = vi.fn(), reload = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <AssignmentForm data={data} onAssigned={assigned} onReload={reload} onVersionChange={vi.fn()} onPreview={vi.fn()} />
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать 11А' }));
  fireEvent.click(screen.getByRole('button', { name: 'Назначить' }));
  const retry = await screen.findByRole('button', { name: 'Повторить назначение' });
  if (status === 409) {
    expect(retry).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Проверить получателей заново' }));
    expect(reload).toHaveBeenCalledOnce();
    expect(assign).toHaveBeenCalledOnce();
    return;
  }
  expect(retry).toBeEnabled();
  fireEvent.click(retry);
  await waitFor(() => expect(assigned).toHaveBeenCalledWith(id(20)));
  expect(assign.mock.calls[1][2]).toEqual(assign.mock.calls[0][2]);
});
it('does not open the assignment report after leaving while the server responds', async () => {
  const response = Promise.withResolvers<{ versionId: string; versionNumber: number; addedCount: number }>();
  vi.mocked(teacherAssignmentsApi.assign).mockReturnValueOnce(response.promise);
  const assigned = vi.fn(), cache = new QueryClient();
  const view = render(<QueryClientProvider client={cache}>
    <AssignmentForm data={data} onAssigned={assigned} onReload={vi.fn()} onVersionChange={vi.fn()} onPreview={vi.fn()} />
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать 11А' }));
  fireEvent.click(screen.getByRole('button', { name: 'Назначить' }));
  await waitFor(() => expect(teacherAssignmentsApi.assign).toHaveBeenCalledOnce());
  view.unmount();
  response.resolve({ versionId: id(20), versionNumber: 1, addedCount: 1 });
  await waitFor(() => expect(cache.isMutating()).toBe(0));
  expect(assigned).not.toHaveBeenCalled();
});

it('selects rosters, previews pupils and replays the exact assignment after a lost response', async () => {
  vi.mocked(teacherAssignmentsApi.assign).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce({ versionId: id(20), versionNumber: 1, addedCount: 2 });
  const assigned = vi.fn(), cache = new QueryClient();
  cache.setQueryData(teacherWorkQueryKeys.list(), []);
  render(<QueryClientProvider client={cache}><AssignmentForm data={data} onAssigned={assigned} onReload={vi.fn()} onVersionChange={vi.fn()} onPreview={vi.fn()} /></QueryClientProvider>);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать 11А' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать 11Б' }));
  expect(screen.getByText('Выбрано: 2 класса · 2 ученика')).toBeVisible();
  fireEvent.click(screen.getAllByRole('button', { name: 'Список учеников' })[0]);
  expect(screen.getByText('Ученик 2')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Назначить' }));
  await screen.findByRole('button', { name: 'Повторить назначение' });
  expect(cache.getQueryState(teacherWorkQueryKeys.list())?.isInvalidated).toBe(false);
  expect(screen.queryByText('Failed to fetch')).not.toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: 'Выбрать 11А' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Повторить назначение' }));
  await waitFor(() => expect(assigned).toHaveBeenCalledWith(id(20)));
  expect(cache.getQueryState(teacherWorkQueryKeys.list())?.isInvalidated).toBe(true);
  const calls = vi.mocked(teacherAssignmentsApi.assign).mock.calls;
  expect(calls[1]).toEqual(calls[0]);
  expect(calls[0][2].classes.map((item) => item.id)).toEqual([id(2), id(3)]);
});

it('offers the confirmed report after a session check even when nobody else is eligible', async () => {
  const response = Promise.withResolvers<{ versionId: string; versionNumber: number; addedCount: number }>();
  vi.mocked(teacherAssignmentsApi.assign).mockReturnValueOnce(response.promise);
  const assigned = vi.fn(), cache = new QueryClient();
  const page = (hidden: boolean, prepare = data) => <QueryClientProvider client={cache}><SessionHidden.Provider value={hidden}>
    <AssignmentForm data={prepare} onAssigned={assigned} onReload={vi.fn()} onVersionChange={vi.fn()} onPreview={vi.fn()} />
  </SessionHidden.Provider></QueryClientProvider>;
  const view = render(page(false));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Выбрать 11А' }));
  fireEvent.click(screen.getByRole('button', { name: 'Назначить' }));
  await waitFor(() => expect(teacherAssignmentsApi.assign).toHaveBeenCalledOnce());
  view.rerender(page(true));
  response.resolve({ versionId: id(20), versionNumber: 1, addedCount: 1 });
  await waitFor(() => expect(cache.isMutating()).toBe(0));
  view.rerender(page(false, { ...data, work: { ...data.work, title: 'Новая тема' }, classes: [] }));
  expect(await screen.findByRole('status')).toHaveTextContent('Назначена версия 1');
  expect(screen.getByRole('status')).not.toHaveTextContent('Новая тема');
  expect(assigned).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('button', { name: 'Открыть отчёт' }));
  expect(assigned).toHaveBeenCalledWith(id(20));
  expect(teacherAssignmentsApi.assign).toHaveBeenCalledOnce();
});
