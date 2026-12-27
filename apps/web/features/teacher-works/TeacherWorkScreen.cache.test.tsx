import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { AssessmentWorkDetail } from '@continuum/shared';
import { ApiError } from '@/lib/api/client';
import { authApi } from '@/lib/auth/client';
import { authQueryKeys, teacherWorkQueryKeys } from '@/lib/query/keys';
import { createQueryClient } from '@/lib/query/query-client';
import { renderWithQueryClient } from '@/test/render-with-query-client';
import TeacherWorkScreen from './TeacherWorkScreen';
import { teacherWorksApi } from './teacher-works.api';

vi.mock('@/components/ContinuumHeader', () => ({ default: () => null }));
vi.mock('@/lib/auth/client', () => ({ authApi: { getSession: vi.fn(), signIn: vi.fn(), signOut: vi.fn() } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('./teacher-works.api', () => ({ teacherWorksApi: { detail: vi.fn(), update: vi.fn(), freeze: vi.fn() } }));

const initial: AssessmentWorkDetail = {
  id: '00000000-0000-4000-8000-000000000001', title: 'МКТ', instructions: '', gradeBand: 'grade_10_11',
  revision: 1, taskCount: 0, maxPoints: 0, updatedAt: '2026-10-17T00:00:00Z', items: [],
};
const fresh = { ...initial, title: 'Название коллеги', revision: 2 };
const key = teacherWorkQueryKeys.detail(initial.id);
const title = 'Название работы';
const session = { user: { id: 'teacher', role: 'teacher' as const, login: 'teacher1', name: 'Учитель' } };
function openWork(queryClient = createQueryClient()) {
  queryClient.setQueryData(authQueryKeys.session(), session);
  return renderWithQueryClient(<TeacherWorkScreen id={initial.id} />, { queryClient });
}
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it('waits for the new revision on immediate return from the list and saves against it', async () => {
  const opening = Promise.withResolvers<AssessmentWorkDetail>();
  vi.mocked(teacherWorksApi.detail).mockResolvedValueOnce(initial).mockReturnValueOnce(opening.promise);
  vi.mocked(teacherWorksApi.update).mockResolvedValueOnce({ ...fresh, title: 'Мой ввод', revision: 3 });
  const { rerender } = openWork();
  expect(await screen.findByLabelText(title)).toHaveValue(initial.title);
  rerender(<p>Работы</p>);
  rerender(<TeacherWorkScreen id={initial.id} />);
  expect(teacherWorksApi.detail).toHaveBeenCalledTimes(2);
  expect(screen.queryByLabelText(title)).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Загружаем работу');
  opening.resolve(fresh);
  const input = await screen.findByLabelText(title);
  expect(input).toHaveValue(fresh.title);
  fireEvent.change(input, { target: { value: 'Мой ввод' } });
  fireEvent.click(screen.getByRole('button', { name: 'К работам' }));
  await waitFor(() => expect(teacherWorksApi.update).toHaveBeenCalledWith(null, initial.id, expect.objectContaining({ title: 'Мой ввод', expectedRevision: 2 })));
});

it('uses the response instead of an expired cache entry to seed the draft', async () => {
  const queryClient = createQueryClient();
  queryClient.setQueryData(key, initial, { updatedAt: 1 });
  vi.mocked(teacherWorksApi.detail).mockResolvedValueOnce(fresh);
  openWork(queryClient);
  await waitFor(() => expect(queryClient.getQueryData(key)).toEqual(fresh));
  expect(await screen.findByLabelText(title)).toHaveValue(fresh.title);
});

it('never opens a cached draft after a 404 and can retry the load', async () => {
  const queryClient = createQueryClient();
  queryClient.setQueryData(key, initial, { updatedAt: 1 });
  vi.mocked(teacherWorksApi.detail).mockRejectedValueOnce(new ApiError(404, 'Работа не найдена.')).mockResolvedValueOnce(fresh);
  openWork(queryClient);
  await waitFor(() => expect(queryClient.getQueryState(key)?.status).toBe('error'));
  expect(screen.queryByLabelText(title)).not.toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent('Работа не найдена.');
  expect(screen.queryByLabelText(title)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByLabelText(title)).toHaveValue(fresh.title);
});

it('ignores a late response belonging to the previous visit', async () => {
  const old = Promise.withResolvers<AssessmentWorkDetail>();
  vi.mocked(teacherWorksApi.detail).mockReturnValueOnce(old.promise).mockResolvedValueOnce(fresh);
  const { rerender, queryClient } = openWork();
  const [, signal] = vi.mocked(teacherWorksApi.detail).mock.calls[0];
  rerender(<p>Работы</p>);
  expect(signal?.aborted).toBe(true);
  rerender(<TeacherWorkScreen id={initial.id} />);
  expect(teacherWorksApi.detail).toHaveBeenCalledTimes(2);
  expect(await screen.findByLabelText(title)).toHaveValue(fresh.title);
  await act(async () => { old.resolve(initial); });
  expect(queryClient.getQueryData(key)).toEqual(fresh);
});

it('waits for a new work even if it was just created in the same client', async () => {
  const other = { ...initial, id: '00000000-0000-4000-8000-000000000002', title: 'Копия' };
  const opening = Promise.withResolvers<AssessmentWorkDetail>();
  vi.mocked(teacherWorksApi.detail).mockResolvedValueOnce(initial).mockReturnValueOnce(opening.promise);
  const { queryClient, rerender } = openWork();
  expect(await screen.findByLabelText(title)).toHaveValue(initial.title);
  queryClient.setQueryData(teacherWorkQueryKeys.detail(other.id), other);
  rerender(<TeacherWorkScreen id={other.id} />);
  expect(screen.queryByLabelText(title)).not.toBeInTheDocument();
  expect(teacherWorksApi.detail).toHaveBeenLastCalledWith(other.id, expect.any(AbortSignal));
  opening.resolve({ ...other, title: fresh.title, revision: 2 });
  expect(await screen.findByLabelText(title)).toHaveValue(fresh.title);
  await waitFor(() => expect(queryClient.getQueryData(key)).toBeUndefined());
});

it('keeps typed input and the mounted editor throughout a background refresh', async () => {
  const background = Promise.withResolvers<AssessmentWorkDetail>();
  vi.mocked(teacherWorksApi.detail).mockResolvedValueOnce(initial).mockReturnValueOnce(background.promise);
  const { queryClient } = openWork();
  const input = await screen.findByLabelText(title);
  fireEvent.change(input, { target: { value: 'Мой ввод' } });
  await act(async () => { void queryClient.invalidateQueries({ queryKey: key }); });
  expect(screen.getByLabelText(title)).toBe(input);
  await act(async () => { background.resolve(fresh); });
  await waitFor(() => expect(queryClient.getQueryData(key)).toEqual(fresh));
  expect(screen.getByLabelText(title)).toBe(input);
  expect(input).toHaveValue('Мой ввод');
});

it('keeps the active draft available to copy if the work disappears during editing', async () => {
  vi.mocked(teacherWorksApi.detail).mockResolvedValueOnce(initial).mockRejectedValueOnce(new ApiError(404, 'Работа не найдена.'));
  const { queryClient } = openWork();
  const input = await screen.findByLabelText(title);
  fireEvent.change(input, { target: { value: 'Мой ввод' } });
  await act(async () => { await queryClient.invalidateQueries({ queryKey: key }); });
  expect(await screen.findByRole('alert')).toHaveTextContent('Работа не найдена.');
  expect(screen.getByLabelText(title)).toBe(input);
  expect(input).toHaveValue('Мой ввод');
});

it('replaces the draft after a conflict only on confirmed successful reload', async () => {
  vi.mocked(teacherWorksApi.detail).mockResolvedValueOnce(initial)
    .mockRejectedValueOnce(new ApiError(404, 'Работа не найдена.')).mockResolvedValueOnce(fresh);
  vi.mocked(teacherWorksApi.update).mockRejectedValueOnce(new ApiError(409, 'Работа изменена.'));
  openWork();
  const input = await screen.findByLabelText(title);
  fireEvent.change(input, { target: { value: 'Мой ввод' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Загрузить актуальную работу' }));
  const dialog = within(screen.getByRole('alertdialog'));
  fireEvent.click(dialog.getByRole('button', { name: 'Загрузить работу' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('Работа не найдена.');
  expect(input).toBeInTheDocument();
  expect(input).toHaveValue('Мой ввод');
  fireEvent.click(dialog.getByRole('button', { name: 'Загрузить работу' }));
  await waitFor(() => expect(screen.getByLabelText(title)).toHaveValue(fresh.title));
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
});

it('requires the original teacher and a fresh load if the session ends during opening', async () => {
  const late = Promise.withResolvers<AssessmentWorkDetail>();
  const retry = Promise.withResolvers<AssessmentWorkDetail>();
  vi.mocked(teacherWorksApi.detail).mockReturnValueOnce(late.promise).mockReturnValueOnce(retry.promise);
  vi.mocked(authApi.signIn).mockResolvedValueOnce(session);
  const { queryClient } = openWork();
  const [, signal] = vi.mocked(teacherWorksApi.detail).mock.calls[0];
  act(() => { queryClient.setQueryData(authQueryKeys.session(), null); });
  const restore = await screen.findByRole('button', { name: 'Войти и открыть' });
  expect(signal?.aborted).toBe(true);
  await act(async () => { late.resolve(initial); });
  expect(screen.queryByLabelText(title)).not.toBeInTheDocument();
  fireEvent.click(restore);
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByLabelText('Логин')).toHaveValue(session.user.login);
  fireEvent.change(dialog.getByLabelText('Пароль для открытия работы'), { target: { value: 'test' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Войти и открыть' }));
  await waitFor(() => expect(teacherWorksApi.detail).toHaveBeenCalledTimes(2));
  expect(screen.queryByLabelText(title)).not.toBeInTheDocument();
  retry.resolve(fresh);
  expect(await screen.findByLabelText(title)).toHaveValue(fresh.title);
  expect(authApi.signIn).toHaveBeenCalledExactlyOnceWith(session.user.login, 'test');
});

it('keeps the existing input and saves it after the original teacher signs in again', async () => {
  vi.mocked(teacherWorksApi.detail).mockResolvedValueOnce(initial);
  vi.mocked(teacherWorksApi.update).mockResolvedValueOnce({ ...initial, title: 'Локальный ввод', revision: 2 });
  vi.mocked(authApi.signIn).mockResolvedValueOnce(session);
  const { queryClient } = openWork();
  const input = await screen.findByLabelText(title);
  fireEvent.change(input, { target: { value: 'Локальный ввод' } });
  act(() => { queryClient.setQueryData(authQueryKeys.session(), null); });
  fireEvent.click(await screen.findByRole('button', { name: 'Войти и сохранить' }));
  expect(input).toBeInTheDocument();
  expect(input).toHaveValue('Локальный ввод');
  expect(teacherWorksApi.update).not.toHaveBeenCalled();
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.change(dialog.getByLabelText('Пароль для сохранения работы'), { target: { value: 'test' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Войти и сохранить' }));
  await waitFor(() => expect(teacherWorksApi.update).toHaveBeenCalledWith(null, initial.id, expect.objectContaining({ title: 'Локальный ввод', expectedRevision: 1 })));
  expect(teacherWorksApi.detail).toHaveBeenCalledOnce();
  expect(screen.getByLabelText(title)).toBe(input);
});

it('offers a fresh login on an initial 401 even if the cached session still looks current', async () => {
  vi.mocked(teacherWorksApi.detail).mockRejectedValueOnce(new ApiError(401, 'Войдите.')).mockResolvedValueOnce(fresh);
  vi.mocked(authApi.signIn).mockResolvedValueOnce(session);
  openWork();
  fireEvent.click(await screen.findByRole('button', { name: 'Войти и открыть' }));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.change(dialog.getByLabelText('Пароль для открытия работы'), { target: { value: 'test' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Войти и открыть' }));
  expect(await screen.findByLabelText(title)).toHaveValue(fresh.title);
  expect(teacherWorksApi.detail).toHaveBeenCalledTimes(2);
});
