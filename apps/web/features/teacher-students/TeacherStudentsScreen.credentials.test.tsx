import '@testing-library/jest-dom/vitest';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { installHistoryPositions } from '@/lib/navigation/history-position';
import { teacherStudentsApi } from './teacher-students.api';
import TeacherStudentsScreen from './TeacherStudentsScreen';

const navigation = vi.hoisted(() => ({ push: vi.fn(), logout: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => navigation }));
vi.mock('@/features/auth/useAuthSession', () => ({ useAuthSession: () => ({ data: { user: { name: 'Учитель', role: 'teacher' } } }) }));
vi.mock('@/features/auth/useAuthLogout', () => ({ useAuthLogout: () => navigation.logout }));
vi.mock('./teacher-students.api');

const id = '123e4567-e89b-12d3-a456-426614174000';
const pupil = { id, name: 'Иванов Иван', login: 'demo' };
const credential = { ...pupil, password: 'test-only-password' };
const issued = { classId: id, credentials: [credential], studentIds: [id], replayed: false };
const create = vi.mocked(teacherStudentsApi.createStudents);
const reset = vi.mocked(teacherStudentsApi.resetPassword);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const unloadBlocked = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
beforeEach(() => {
  vi.mocked(teacherStudentsApi.getClasses).mockResolvedValue({ classes: [] });
  vi.mocked(teacherStudentsApi.getStudents).mockResolvedValue({ students: [{
    ...pupil, isActive: true, classId: null, firstName: null, lastName: null, middleName: null, gradeBands: [],
  }] });
  create.mockResolvedValue(issued);
  reset.mockResolvedValue({ credential, replayed: false });
});
afterEach(() => { cleanup(); onlineManager.setOnline(true); vi.restoreAllMocks(); vi.resetAllMocks(); });

async function start() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><TeacherStudentsScreen /></QueryClientProvider>);
  await screen.findByText(pupil.login);
}
async function draft() {
  await start();
  click('Добавить списком');
  fireEvent.change(screen.getByLabelText('Название'), { target: { value: '8А' } });
  fireEvent.change(screen.getByLabelText('Список учеников'), { target: { value: pupil.name } });
}
async function submit() {
  await draft();
  click('Проверить список');
  click('Создать класс и учеников');
}
// Inspect the capture phase before suppressing jsdom's actual navigation.
function works(options = {}) {
  const link = screen.getByRole('link', { name: 'Работы' });
  let blocked = false;
  link.addEventListener('click', (event) => { blocked = event.defaultPrevented; event.preventDefault(); }, { once: true });
  fireEvent.click(link, options);
  return blocked;
}
async function menu(trigger: string, item: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: trigger }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
}
async function resetPupil() {
  await menu('Действия: Иванов Иван', 'Сбросить пароль');
  click('Сбросить пароль');
}
async function stay() {
  await screen.findByRole('alertdialog');
  expect(screen.getByRole('button', { name: 'Вернуться' })).toHaveFocus();
  click('Вернуться');
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
}

it('retains issued passwords on stay and follows the requested section only after confirmation', async () => {
  await submit();
  await screen.findByText('Доступы готовы');
  expect(works({ metaKey: true })).toBe(false);
  const link = screen.getByRole('link', { name: 'Работы' });
  link.setAttribute('target', '_blank');
  expect(works()).toBe(false);
  link.removeAttribute('target');
  expect(works()).toBe(true);
  await stay();
  expect(navigation.push).not.toHaveBeenCalled();
  expect(screen.getAllByText(credential.password)).toHaveLength(2);
  expect(unloadBlocked()).toBe(true);
  works();
  await screen.findByRole('alertdialog', { name: 'Закрыть доступы?' });
  click('Доступы сохранены');
  await waitFor(() => expect(navigation.push).toHaveBeenCalledExactlyOnceWith('/teacher/works'));
  expect(unloadBlocked()).toBe(false);
  expect(create).toHaveBeenCalledOnce();
});

it('keeps both draft fields and reviewed edits when cancelling navigation', async () => {
  await draft();
  expect(unloadBlocked()).toBe(true);
  works();
  await stay();
  expect(screen.getByLabelText('Название')).toHaveValue('8А');
  expect(screen.getByLabelText('Список учеников')).toHaveValue(pupil.name);
  click('Проверить список');
  fireEvent.change(screen.getByLabelText('Имя, строка 1'), { target: { value: 'Пётр' } });
  works();
  await stay();
  expect(screen.getByLabelText('Имя, строка 1')).toHaveValue('Пётр');
  expect(create).not.toHaveBeenCalled();
});

it('blocks navigation during creation and preserves the same request after an uncertain response', async () => {
  let fail!: (error: Error) => void;
  create.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
  await submit();
  await screen.findByRole('button', { name: 'Создаём учеников…' });
  expect(screen.getByRole('status')).toHaveTextContent('Дождитесь ответа');
  expect(works()).toBe(true);
  expect(unloadBlocked()).toBe(true);
  await menu('Профиль: Учитель', 'Выйти');
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(navigation.logout).not.toHaveBeenCalled();
  await act(async () => fail(new TypeError('Нет ответа')));
  await screen.findByText('Нет ответа');
  works();
  expect(await screen.findByRole('alertdialog')).toHaveAccessibleDescription(/Пароли могут стать недоступны.*без дубликатов/);
  await stay();
  click('Повторить запрос');
  await screen.findByText('Доступы готовы');
  expect(create.mock.calls[0][1]).toEqual(create.mock.calls[1][1]);
  expect(navigation.push).not.toHaveBeenCalled();
});

it('guards logout after reset and keeps the new password until explicit confirmation', async () => {
  await start();
  await resetPupil();
  await screen.findByText('Доступы готовы');
  expect(unloadBlocked()).toBe(true);
  await menu('Профиль: Учитель', 'Выйти');
  await stay();
  expect(navigation.logout).not.toHaveBeenCalled();
  expect(screen.getAllByText(credential.password)).toHaveLength(2);
  await menu('Профиль: Учитель', 'Выйти');
  await screen.findByRole('alertdialog', { name: 'Закрыть доступы?' });
  click('Доступы сохранены');
  await waitFor(() => expect(navigation.logout).toHaveBeenCalledOnce());
  expect(reset).toHaveBeenCalledOnce();
});

it.each([new TypeError('Нет ответа'), new ApiError(408, 'Таймаут')])('keeps a pending password reset after %s and dismissal', async (error) => {
  let fail!: (error: Error) => void;
  reset.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
  await start();
  await resetPupil();
  await screen.findByRole('button', { name: 'Выполняем…' });
  expect(unloadBlocked()).toBe(true);
  await act(async () => fail(error));
  await screen.findByRole('alert');
  click('Отмена');
  expect(screen.getByRole('alert')).toHaveTextContent(/Сброс пароля не подтверждён.*на этой странице/);
  works();
  expect(await screen.findByRole('alertdialog')).toHaveAccessibleDescription(/Сброс пароля не подтверждён.*на этой странице/);
  await stay();
  await resetPupil();
  await screen.findByText('Доступы готовы');
  expect(reset.mock.calls[0][1]).toEqual(reset.mock.calls[1][1]);
  click('К списку учеников');
  click('Доступы сохранены');
  await waitFor(() => expect(unloadBlocked()).toBe(false));
});

it('does not queue an offline class creation or freeze editable rows after a local refusal', async () => {
  await draft();
  click('Проверить список');
  onlineManager.setOnline(false);
  click('Создать класс и учеников');
  expect(await screen.findByRole('alert')).toHaveTextContent('Запрос не отправлен');
  expect(screen.getByLabelText('Имя, строка 1')).toBeEnabled();
  await act(async () => onlineManager.setOnline(true));
  expect(create).not.toHaveBeenCalled();
  click('Создать класс и учеников');
  await screen.findByText('Доступы готовы');
  expect(create).toHaveBeenCalledOnce();
});

it('does not queue a password reset or report an unknown result for a local offline refusal', async () => {
  await start();
  onlineManager.setOnline(false);
  await resetPupil();
  expect(await screen.findByRole('alert')).toHaveTextContent('Запрос не отправлен');
  click('Отмена');
  await act(async () => onlineManager.setOnline(true));
  expect(reset).not.toHaveBeenCalled();
  expect(unloadBlocked()).toBe(false);
  expect(works()).toBe(false);
});

it('retains the original request across an offline retry following an uncertain write', async () => {
  create.mockRejectedValueOnce(new TypeError('Нет ответа'));
  await submit();
  await screen.findByText('Нет ответа');
  onlineManager.setOnline(false);
  click('Повторить запрос');
  expect(await screen.findByRole('alert')).toHaveTextContent('Запрос не отправлен');
  expect(screen.getByLabelText('Имя, строка 1')).toBeDisabled();
  works();
  expect(await screen.findByRole('alertdialog')).toHaveAccessibleDescription(/Пароли могут стать недоступны.*без дубликатов/);
  await stay();
  await act(async () => onlineManager.setOnline(true));
  expect(create).toHaveBeenCalledOnce();
  click('Повторить запрос');
  await screen.findByText('Доступы готовы');
  expect(create.mock.calls[0][1]).toEqual(create.mock.calls[1][1]);
});

it('shows issued passwords without waiting for a stalled roster refresh', async () => {
  await draft();
  const getStudents = vi.mocked(teacherStudentsApi.getStudents);
  getStudents.mockImplementationOnce(() => new Promise(() => {}));
  click('Проверить список');
  click('Создать класс и учеников');
  await screen.findByText('Доступы готовы');
  expect(getStudents).toHaveBeenCalledTimes(2);
  expect(screen.getAllByText(credential.password)).toHaveLength(2);
});

it('restores the current history position on Back, then resumes only on confirmation', async () => {
  installHistoryPositions();
  const previous = history.state;
  history.pushState({}, '');
  const origin = history.state;
  const go = vi.spyOn(history, 'go').mockImplementation(() => {});
  const pop = (state: object) => fireEvent(window, new PopStateEvent('popstate', { state }));
  await submit();
  await screen.findByText('Доступы готовы');
  pop(previous);
  expect(go).toHaveBeenCalledWith(1);
  pop(origin);
  await stay();
  expect(go).toHaveBeenCalledOnce();
  expect(screen.getAllByText(credential.password)).toHaveLength(2);
  pop(previous);
  pop(origin);
  await screen.findByRole('alertdialog');
  click('Доступы сохранены');
  await waitFor(() => expect(go).toHaveBeenLastCalledWith(-1));
  expect(go).toHaveBeenCalledTimes(3);
});
