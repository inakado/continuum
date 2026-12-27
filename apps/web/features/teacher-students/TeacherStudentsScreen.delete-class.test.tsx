import '@testing-library/jest-dom/vitest';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SchoolClass, TeacherStudent } from '@continuum/shared';
import { ApiError } from '@/lib/api/client';
import { teacherStudentsQueryKeys } from '@/lib/query/keys';
import { teacherStudentsApi } from './teacher-students.api';
import TeacherStudentsScreen from './TeacherStudentsScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/ContinuumHeader', () => ({ default: () => null }));
vi.mock('./teacher-students.api');

const target: SchoolClass = { id: 'a', title: '11А', grade: 11, academicYear: 2026, studentCount: 2, isArchived: false };
const other = { ...target, id: 'b', title: '11Б', studentCount: 1 };
function student(id: string, classId: string | null, isActive = true): TeacherStudent {
  return { id, classId, name: 'Ученик ' + id, login: 'login-' + id, isActive, lifecycleRevision: 3, firstName: null, lastName: null, middleName: null, gradeBands: [] };
}
const pupils = [student('one', 'a'), student('two', 'a', false), student('three', 'b')];
const transferred = [student('one', 'a'), student('two', 'b', false), student('three', 'a')];
const panel = () => within(screen.getByRole('region', { name: 'Подтверждение удаления класса' }));
const select = () => screen.getByRole('combobox', { name: 'Класс' });
const confirm = () => panel().getByRole('button', { name: 'Удалить класс и учеников' });
const remove = vi.mocked(teacherStudentsApi.deleteClass);
const getStudents = vi.mocked(teacherStudentsApi.getStudents);
const getClasses = vi.mocked(teacherStudentsApi.getClasses);

beforeEach(() => {
  vi.resetAllMocks();
  getClasses.mockResolvedValue({ classes: [target, other] });
  getStudents.mockResolvedValue({ students: pupils });
  remove.mockResolvedValue({ id: target.id, deletedStudentsCount: 2 });
});
afterEach(() => { cleanup(); onlineManager.setOnline(true); });

async function openPanel(withStudents = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
  render(<QueryClientProvider client={client}><TeacherStudentsScreen /></QueryClientProvider>);
  await screen.findByText('login-one');
  fireEvent.change(select(), { target: { value: target.id } });
  fireEvent.click(screen.getByRole('button', { name: 'Удалить класс' }));
  if (withStudents) fireEvent.click(panel().getByRole('checkbox'));
  return client;
}

it('refuses to delete a different pupil after a transfer with the same class size', async () => {
  await openPanel();
  const search = screen.getByRole('searchbox', { name: 'Поиск' });
  fireEvent.change(search, { target: { value: 'login-one' } });
  getStudents.mockResolvedValue({ students: transferred });
  fireEvent.click(confirm());
  expect(await panel().findByRole('alert')).toHaveTextContent('Состав класса изменился');
  expect(remove).not.toHaveBeenCalled();
  expect(panel().getByRole('alert')).toHaveTextContent('Проверьте список учеников перед удалением.');
  expect(panel().getAllByRole('button')).toHaveLength(1);
  fireEvent.click(panel().getByRole('button', { name: 'Вернуться к списку' }));
  expect(search).toHaveValue('');
  expect(screen.getByRole('heading', { name: 'Ученики' })).toHaveFocus();
  expect(await screen.findByText('login-three')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Удалить класс' }));
  expect(panel().getByRole('checkbox')).not.toBeChecked();
});

it('does not silently retarget the confirmation when the roster cache refreshes', async () => {
  const client = await openPanel();
  act(() => { client.setQueryData(teacherStudentsQueryKeys.all(), { students: transferred }); });
  await screen.findByText('login-three');
  expect(panel().queryByRole('button', { name: /Удалить/ })).not.toBeInTheDocument();
  expect(panel().getByRole('alert')).toHaveTextContent('Состав класса изменился');
  expect(remove).not.toHaveBeenCalled();
});

it.each(['students', 'classes'])('stops on a failed %s read and requires a fresh explicit confirmation', async (route) => {
  await openPanel();
  const query = route === 'students' ? getStudents : getClasses;
  query.mockRejectedValueOnce(new TypeError('offline'));
  fireEvent.click(confirm());
  expect(await panel().findByRole('alert')).toHaveTextContent('Не удалось проверить состав класса');
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(confirm());
  await waitFor(() => expect(select()).toHaveValue('all'));
  expect(remove).toHaveBeenCalledOnce();
  expect(query).toHaveBeenCalledTimes(4);
});

it.each(['cancel', 'switch'])('does not delete after a late read on %s', async (action) => {
  await openPanel();
  const deferred = Promise.withResolvers<{ students: TeacherStudent[] }>();
  getStudents.mockReturnValueOnce(deferred.promise);
  fireEvent.click(confirm());
  await waitFor(() => expect(getStudents).toHaveBeenCalledTimes(2));
  expect(remove).not.toHaveBeenCalled();
  if (action === 'cancel') fireEvent.click(panel().getByRole('button', { name: 'Отмена' }));
  else fireEvent.change(select(), { target: { value: other.id } });
  expect(screen.queryByRole('region', { name: 'Подтверждение удаления класса' })).not.toBeInTheDocument();
  await act(async () => deferred.resolve({ students: pupils }));
  expect(remove).not.toHaveBeenCalled();
});

it('closes deletion and shows only unassigned pupils when switching to Без класса', async () => {
  getStudents.mockResolvedValue({ students: [...pupils, student('free', null)] });
  await openPanel();
  fireEvent.change(select(), { target: { value: 'none' } });
  expect(screen.queryByRole('region', { name: 'Подтверждение удаления класса' })).not.toBeInTheDocument();
  expect(screen.getByText('login-free')).toBeVisible();
  expect(screen.queryByText('login-one')).not.toBeInTheDocument();
  expect(screen.queryByText(/login-two/)).not.toBeInTheDocument();
  expect(screen.queryByText('login-three')).not.toBeInTheDocument();
  fireEvent.change(select(), { target: { value: 'all' } });
  expect(screen.getByText('login-one')).toBeVisible();
  expect(screen.getByText('login-free')).toBeVisible();
  expect(remove).not.toHaveBeenCalled();
});

it('checks all IDs, including inactive pupils hidden by search, independent of their order', async () => {
  await openPanel();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск' }), { target: { value: 'login-one' } });
  expect(screen.queryByText('login-two')).not.toBeInTheDocument();
  getStudents.mockResolvedValue({ students: [...pupils].reverse() });
  fireEvent.click(confirm());
  await waitFor(() => expect(select()).toHaveValue('all'));
  expect(remove).toHaveBeenCalledOnce();
  expect(remove).toHaveBeenCalledWith(null, {
    id: target.id, deleteStudents: true,
    expected: {
      id: 'a', title: '11А', grade: 11, academicYear: 2026, isArchived: false,
      students: [
        { id: 'one', isActive: true, lifecycleRevision: 3 },
        { id: 'two', isActive: false, lifecycleRevision: 3 },
      ],
    },
  }, expect.anything());
  expect(getStudents.mock.invocationCallOrder[1]).toBeLessThan(remove.mock.invocationCallOrder[0]);
  expect(getClasses.mock.invocationCallOrder[1]).toBeLessThan(remove.mock.invocationCallOrder[0]);
});

it.each([{ isActive: false }, { lifecycleRevision: 5 }])('rejects a changed account state %j', async (patch) => {
  await openPanel();
  getStudents.mockResolvedValue({ students: pupils.map(s => s.id === 'one' ? { ...s, ...patch } : s) });
  fireEvent.click(confirm());
  expect(await panel().findByRole('alert')).toHaveTextContent('Состав класса изменился');
  expect(remove).not.toHaveBeenCalled();
});

it('requires a new confirmation after a server conflict even if the refreshed data is identical', async () => {
  await openPanel();
  remove.mockRejectedValueOnce(new ApiError(409, 'Изменение', 'CLASS_ROSTER_CHANGED'));
  fireEvent.click(confirm());
  const back = await panel().findByRole('button', { name: 'Вернуться к списку' });
  expect(back).toHaveFocus();
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(panel().queryByRole('checkbox')).not.toBeInTheDocument();
  expect(getClasses).toHaveBeenCalledTimes(3);
  expect(getStudents).toHaveBeenCalledTimes(3);
  expect(remove).toHaveBeenCalledOnce();
  fireEvent.click(back);
  fireEvent.click(screen.getByRole('button', { name: 'Удалить класс' }));
  expect(panel().getByRole('checkbox')).not.toBeChecked();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('does not queue a destructive confirmation for a later reconnect', async () => {
  await openPanel();
  onlineManager.setOnline(false);
  fireEvent.click(confirm());
  expect(await panel().findByRole('alert')).toHaveTextContent('Не удалось проверить состав класса');
  await act(async () => onlineManager.setOnline(true));
  expect(remove).not.toHaveBeenCalled();
});

it('discards a check interrupted by going offline even when its read eventually succeeds', async () => {
  await openPanel();
  const deferred = Promise.withResolvers<{ students: TeacherStudent[] }>();
  getStudents.mockReturnValueOnce(deferred.promise);
  fireEvent.click(confirm());
  await waitFor(() => expect(getStudents).toHaveBeenCalledTimes(2));
  act(() => onlineManager.setOnline(false));
  expect(await panel().findByRole('alert')).toHaveTextContent('Не удалось проверить состав класса');
  await act(async () => { onlineManager.setOnline(true); deferred.resolve({ students: pupils }); });
  expect(remove).not.toHaveBeenCalled();
});

it('does not let a late response override a roster change already seen during the check', async () => {
  const client = await openPanel();
  const deferred = Promise.withResolvers<{ students: TeacherStudent[] }>();
  getStudents.mockReturnValueOnce(deferred.promise);
  fireEvent.click(confirm());
  await waitFor(() => expect(getStudents).toHaveBeenCalledTimes(2));
  act(() => { client.setQueryData(teacherStudentsQueryKeys.all(), { students: transferred }); });
  expect(await panel().findByRole('alert')).toHaveTextContent('Состав класса изменился');
  await act(async () => deferred.resolve({ students: pupils }));
  expect(remove).not.toHaveBeenCalled();
  expect(panel().getByRole('alert')).toHaveTextContent('Состав класса изменился');
});

it('rejects offline deletion of the class alone without dispatching a delayed request', async () => {
  await openPanel(false);
  onlineManager.setOnline(false);
  fireEvent.click(panel().getByRole('button', { name: 'Удалить класс' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Нет сети');
  await act(async () => onlineManager.setOnline(true));
  expect(remove).not.toHaveBeenCalled();
});

it('shows the remaining students when the class was deleted in another window', async () => {
  await openPanel(false);
  getClasses.mockResolvedValue({ classes: [other] });
  getStudents.mockResolvedValue({ students: [pupils[2]] });
  remove.mockRejectedValueOnce(new ApiError(404, 'Класс не найден.', 'CLASS_NOT_FOUND'));
  fireEvent.click(panel().getByRole('button', { name: 'Удалить класс' }));
  expect(await screen.findByText('Класс не найден.')).toBeVisible();
  expect(select()).toHaveValue('all');
  expect(screen.getByText('login-three')).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Подтверждение удаления класса' })).not.toBeInTheDocument();
  expect(remove).toHaveBeenCalledOnce();
});

it('preserves accounts by default', async () => {
  await openPanel(false);
  fireEvent.click(panel().getByRole('button', { name: 'Удалить класс' }));
  await waitFor(() => expect(remove).toHaveBeenCalledWith(null, { id: target.id, deleteStudents: false }, expect.anything()));
});
