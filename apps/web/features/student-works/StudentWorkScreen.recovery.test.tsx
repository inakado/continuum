import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SolutionAnswer, StudentWorkDetail } from '@continuum/shared';
import { SessionHidden } from '@/components/ui/SessionPortal';
import RoleGuard from '@/features/auth/RoleGuard';
import { authApi } from '@/lib/auth/client';
import { ApiError } from '@/lib/api/client';
import { solutionsApi } from '@/lib/assessment/solutions.api';
import { authQueryKeys } from '@/lib/query/keys';
import { renderWithQueryClient } from '@/test/render-with-query-client';
import StudentWorkScreen from './StudentWorkScreen';
import { studentWorksApi } from './student-works.api';

vi.mock('@/components/ContinuumHeader', () => ({ default: () => null }));
vi.mock('next/navigation', () => ({ usePathname: () => '/student/works/current', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/auth/client', () => ({ authApi: { getSession: vi.fn(), signIn: vi.fn(), signOut: vi.fn() } }));
vi.mock('./student-works.api', () => ({ studentWorksApi: { detail: vi.fn(), availability: vi.fn(), save: vi.fn(), finish: vi.fn() } }));
vi.mock('@/lib/assessment/solutions.api', () => ({ solutionsApi: { list: vi.fn(), upload: vi.fn(), remove: vi.fn() } }));

const owner = { user: { id: 'first', role: 'student' as const, login: 'first', name: 'Ученик' } };
const id = '00000000-0000-4000-8000-000000000001';
const taskId = '00000000-0000-4000-8000-000000000002';
const work: StudentWorkDetail = {
  id, title: 'Работа', versionNumber: 1, taskCount: 1, assignedAt: '2026-10-17T00:00:00Z', revision: 1, status: 'in_progress',
  answeredCount: 0, startedAt: '2026-10-17T00:00:00Z', completedAt: null, result: null, instructions: '', answers: {},
  items: [{ id: taskId, title: 'Газ', type: 'short_number', statement: 'Найдите давление.', images: {}, maxPoints: 1 }],
};
const photo: SolutionAnswer = { taskId, title: 'Газ', maxPoints: 1, revision: 0, locked: false, photos: [] };

beforeEach(() => {
  vi.mocked(authApi.getSession).mockResolvedValue(owner);
  vi.mocked(authApi.signIn).mockResolvedValue(owner);
  vi.mocked(studentWorksApi.availability).mockResolvedValue({ id });
  vi.mocked(studentWorksApi.detail).mockResolvedValue(work);
  vi.mocked(solutionsApi.list).mockResolvedValue([photo]);
});
afterEach(() => { cleanup(); vi.resetAllMocks(); sessionStorage.clear(); });

function show() {
  const { queryClient } = renderWithQueryClient(<RoleGuard requiredRole="student"><StudentWorkScreen id={id} /></RoleGuard>);
  return async (session: typeof owner | null) => {
    await act(async () => { queryClient.setQueryData(authQueryKeys.session(), session); });
  };
}
async function signBackIn() {
  fireEvent.change(await screen.findByLabelText('Пароль для продолжения работы'), { target: { value: 'test' } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти и продолжить' }));
  await waitFor(() => expect(screen.queryByLabelText('Пароль для продолжения работы')).not.toBeInTheDocument());
}

it('can still sign in as the original owner if the session expires during the initial work read', async () => {
  const detail = Promise.withResolvers<StudentWorkDetail>();
  vi.mocked(studentWorksApi.detail).mockReturnValueOnce(detail.promise);
  const session = show();
  await waitFor(() => expect(studentWorksApi.detail).toHaveBeenCalledOnce());
  await session(null);
  await act(async () => { detail.resolve(work); await detail.promise; });
  await signBackIn();
  expect(authApi.signIn).toHaveBeenCalledWith(owner.user.login, 'test');
  expect(await screen.findByRole('textbox', { name: 'Ответ: Газ' })).toBeEnabled();
});

it.each(['here', 'another tab'])('retries exactly the unconfirmed answer when the owner signs in from %s', async (source) => {
  const first = Promise.withResolvers<StudentWorkDetail>();
  const save = vi.mocked(studentWorksApi.save).mockReturnValueOnce(first.promise).mockResolvedValue({ ...work, revision: 2, answeredCount: 1 });
  const session = show();
  fireEvent.change(await screen.findByRole('textbox', { name: 'Ответ: Газ' }), { target: { value: '17' } });
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  await session(null);
  await screen.findByLabelText('Пароль для продолжения работы');
  await act(async () => { first.reject(new ApiError(401, 'Войдите снова')); });
  if (source === 'here') await signBackIn();
  else {
    // Wait until the ordinary autosave debounce has elapsed while the session is absent.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 450)); });
    expect(save).toHaveBeenCalledOnce();
    await session(owner);
  }
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
  expect(screen.getByRole('textbox', { name: 'Ответ: Газ' })).toHaveValue('17');
  expect(await screen.findByText('Сохранено')).toBeVisible();
});

it.each(['confirmed', 'lost', 'retry read', 'not received', 'late loss'])('checks a finish interrupted by verification before enabling new input (%s)', async (outcome) => {
  const response = Promise.withResolvers<StudentWorkDetail>();
  const finish = vi.mocked(studentWorksApi.finish).mockReturnValueOnce(response.promise);
  const completed: StudentWorkDetail = { ...work, status: 'completed', revision: 2, completedAt: '2026-10-17T00:01:00Z', result: { correctCount: 0, incorrectCount: 1 } };
  const check = Promise.withResolvers<StudentWorkDetail>();
  const read = vi.mocked(studentWorksApi.detail).mockResolvedValueOnce(work).mockReturnValueOnce(check.promise).mockResolvedValue(completed);
  const view = (locked: boolean) => <RoleGuard requiredRole="student">
    <SessionHidden value={locked}><StudentWorkScreen id={id} /></SessionHidden>
  </RoleGuard>;
  const { rerender } = renderWithQueryClient(view(false));
  fireEvent.click(await screen.findByRole('button', { name: 'Завершить работу' }));
  fireEvent.click(screen.getByRole('button', { name: 'Завершить с пропусками' }));
  await waitFor(() => expect(finish).toHaveBeenCalledOnce());
  rerender(view(true));
  if (outcome === 'late loss') rerender(view(false));
  await act(async () => {
    if (outcome === 'confirmed') response.resolve(completed);
    else response.reject(new TypeError('offline'));
  });
  if (outcome !== 'late loss') {
    expect(read).toHaveBeenCalledOnce();
    rerender(view(false));
  }
  const input = () => screen.getByRole('textbox', { name: 'Ответ: Газ' });
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  expect(input()).toBeDisabled();
  if (outcome === 'retry read') {
    await act(async () => check.reject(new ApiError(408, 'Истекло время ожидания')));
    fireEvent.click(await screen.findByRole('button', { name: 'Проверить завершение' }));
  } else await act(async () => check.resolve(outcome === 'not received' ? work : completed));
  if (outcome === 'not received') await waitFor(() => expect(input()).toBeEnabled());
  else {
    expect(await screen.findByText('Работа завершена')).toBeVisible();
    expect(input()).toBeDisabled();
  }
  expect(read).toHaveBeenCalledTimes(outcome === 'retry read' ? 3 : 2);
  expect(finish).toHaveBeenCalledOnce();
  expect(studentWorksApi.save).not.toHaveBeenCalled();
});

it.each(['accepted', 'lost'])('checks a photo removed during session verification without repeating DELETE (%s)', async (outcome) => {
  vi.mocked(studentWorksApi.detail).mockResolvedValue({ ...work, items: [{ ...work.items[0], type: 'extended' }] });
  const sheet: SolutionAnswer['photos'][number] = { id, contentType: 'image/png', sizeBytes: 3, url: '/assessment-solutions/photo', createdAt: '2026-10-18T00:00:00Z' };
  const removed = [{ ...photo, revision: 2 }];
  const list = vi.mocked(solutionsApi.list).mockResolvedValueOnce([{ ...photo, revision: 1, photos: [sheet] }]).mockResolvedValue(removed);
  const response = Promise.withResolvers<SolutionAnswer[]>();
  const remove = vi.mocked(solutionsApi.remove).mockReturnValueOnce(response.promise);
  const view = (locked: boolean) => <RoleGuard requiredRole="student">
    <SessionHidden value={locked}><StudentWorkScreen id={id} /></SessionHidden>
  </RoleGuard>;
  const { rerender } = renderWithQueryClient(view(false));
  fireEvent.keyDown(await screen.findByRole('button', { name: 'Действия с фото 1' }), { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Удалить фото' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Удалить фото' }));
  await waitFor(() => expect(remove).toHaveBeenCalledOnce());
  rerender(view(true));
  await act(async () => {
    if (outcome === 'accepted') response.resolve(removed);
    else response.reject(new TypeError('lost'));
  });
  expect(list).toHaveBeenCalledOnce();
  rerender(view(false));
  await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(screen.getByText('Фото ещё не добавлены')).toBeVisible();
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Действия с фото 1' })).not.toBeInTheDocument());
  expect(remove).toHaveBeenCalledOnce();
});

it('resumes a photo interrupted by verification even if the session never became null', async () => {
  vi.mocked(studentWorksApi.detail).mockResolvedValue({ ...work, items: [{ ...work.items[0], type: 'extended' }] });
  const first = Promise.withResolvers<SolutionAnswer[]>();
  const upload = vi.mocked(solutionsApi.upload).mockReturnValueOnce(first.promise).mockResolvedValue([{ ...photo, revision: 1 }]);
  const view = (locked: boolean) => <RoleGuard requiredRole="student">
    <SessionHidden value={locked}><StudentWorkScreen id={id} /></SessionHidden>
  </RoleGuard>;
  const { rerender } = renderWithQueryClient(view(false));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Добавить фото' })).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Выбрать фотографии решения'), { target: { files: [new File(['x'], 'one.png', { type: 'image/png' })] } });
  await waitFor(() => expect(upload).toHaveBeenCalledOnce());
  rerender(view(true));
  await act(async () => first.resolve([{ ...photo, revision: 1 }]));
  expect(upload).toHaveBeenCalledOnce();
  rerender(view(false));
  await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
  expect(upload.mock.calls[1]).toEqual(upload.mock.calls[0]);
  expect(await screen.findByText('Загружено файлов: 1 из 1')).toBeVisible();
});

it.each(['here', 'another tab'])('resumes the same pending photo after the owner signs in from %s', async (source) => {
  vi.mocked(studentWorksApi.detail).mockResolvedValue({ ...work, items: [{ ...work.items[0], type: 'extended' }] });
  const first = Promise.withResolvers<SolutionAnswer[]>();
  const upload = vi.mocked(solutionsApi.upload).mockReturnValueOnce(first.promise).mockResolvedValue([{ ...photo, revision: 1 }]);
  const session = show();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Добавить фото' })).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Выбрать фотографии решения'), { target: { files: [new File(['x'], 'one.png', { type: 'image/png' })] } });
  await waitFor(() => expect(upload).toHaveBeenCalledOnce());
  await session(null);
  await screen.findByLabelText('Пароль для продолжения работы');
  await act(async () => { first.reject(new ApiError(401, 'Войдите снова')); });
  expect(upload).toHaveBeenCalledOnce();
  if (source === 'here') await signBackIn();
  else await session(owner);
  await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
  expect(upload.mock.calls[1]).toEqual(upload.mock.calls[0]);
  expect(await screen.findByText('Загружено файлов: 1 из 1')).toBeVisible();
});

it.each(['answer', 'photo'])('waits for the interrupted %s when its 401 arrives after the same student signs back in', async (kind) => {
  const first = Promise.withResolvers<never>();
  const save = vi.mocked(studentWorksApi.save).mockReturnValueOnce(first.promise).mockResolvedValue({ ...work, revision: 2, answeredCount: 1 });
  const upload = vi.mocked(solutionsApi.upload).mockReturnValueOnce(first.promise).mockResolvedValue([{ ...photo, revision: 1 }]);
  if (kind === 'photo') vi.mocked(studentWorksApi.detail).mockResolvedValue({ ...work, items: [{ ...work.items[0], type: 'extended' }] });
  const session = show();
  if (kind === 'answer') {
    fireEvent.change(await screen.findByRole('textbox', { name: 'Ответ: Газ' }), { target: { value: '17' } });
  } else {
    await waitFor(() => expect(screen.getByRole('button', { name: 'Добавить фото' })).toBeEnabled());
    fireEvent.change(screen.getByLabelText('Выбрать фотографии решения'), { target: { files: [new File(['x'], 'one.png', { type: 'image/png' })] } });
  }
  const sent = kind === 'answer' ? save : upload;
  await waitFor(() => expect(sent).toHaveBeenCalledOnce());
  await session(null);
  await signBackIn();
  expect(sent).toHaveBeenCalledOnce();
  await act(async () => { first.reject(new ApiError(401, 'Войдите снова')); });
  await waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
  expect(sent.mock.calls[1]).toEqual(sent.mock.calls[0]);
  expect(authApi.signIn).toHaveBeenCalledOnce();
  expect(screen.queryByLabelText('Пароль для продолжения работы')).not.toBeInTheDocument();
});

it('keeps manual photo retry available on a temporary refresh error after login', async () => {
  vi.mocked(studentWorksApi.detail).mockResolvedValue({ ...work, items: [{ ...work.items[0], type: 'extended' }] });
  vi.mocked(solutionsApi.list).mockResolvedValueOnce([photo]).mockRejectedValueOnce(new ApiError(429, 'Попробуйте позже.'));
  const upload = vi.mocked(solutionsApi.upload).mockRejectedValueOnce(new ApiError(401, 'Войдите снова')).mockResolvedValue([{ ...photo, revision: 1 }]);
  show();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Добавить фото' })).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Выбрать фотографии решения'), { target: { files: [new File(['x'], 'one.png', { type: 'image/png' })] } });
  fireEvent.change(await screen.findByLabelText('Пароль для продолжения работы'), { target: { value: 'test' } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти и продолжить' }));
  expect(await screen.findByText('Попробуйте позже.')).toBeVisible();
  expect(screen.queryByLabelText('Пароль для продолжения работы')).not.toBeInTheDocument();
  expect(upload).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Обновить фото и повторить' }));
  expect(await screen.findByText('Загружено файлов: 1 из 1')).toBeVisible();
  expect(upload.mock.calls[1]).toEqual(upload.mock.calls[0]);
});

it.each(['answer', 'finish'])('does not retry a pending %s for a different student after expiry', async (kind) => {
  const first = Promise.withResolvers<StudentWorkDetail>();
  const write = kind === 'answer' ? studentWorksApi.save : studentWorksApi.finish;
  vi.mocked(write).mockReturnValueOnce(first.promise);
  const session = show();
  if (kind === 'answer') fireEvent.change(await screen.findByRole('textbox', { name: 'Ответ: Газ' }), { target: { value: '17' } });
  else {
    fireEvent.click(await screen.findByRole('button', { name: 'Завершить работу' }));
    fireEvent.click(screen.getByRole('button', { name: 'Завершить с пропусками' }));
  }
  await waitFor(() => expect(write).toHaveBeenCalledOnce());
  await session(null);
  await screen.findByLabelText('Пароль для продолжения работы');
  await act(async () => {
    if (kind === 'answer') first.reject(new ApiError(401, 'Войдите снова'));
    else first.resolve({ ...work, status: 'completed', revision: 2, result: { correctCount: 0, incorrectCount: 1 } });
  });
  vi.mocked(studentWorksApi.detail).mockRejectedValue(new ApiError(404, 'Недоступно'));
  await session({ user: { ...owner.user, id: 'second', login: 'second' } });
  expect(await screen.findByText('Работа больше недоступна')).toBeVisible();
  expect(write).toHaveBeenCalledOnce();
  expect(screen.queryByText('Работа завершена')).not.toBeInTheDocument();
  expect(screen.queryByDisplayValue('17')).not.toBeInTheDocument();
});
