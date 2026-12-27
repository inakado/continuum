import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, within, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AssessmentStatistics, ScoreDistribution } from '@continuum/shared';
import { useCorrectBankTask } from '@/features/teacher-bank/use-teacher-bank';
import { teacherBankApi } from '@/features/teacher-bank/teacher-bank.api';
import { useAssignWork, useRevokeAssignment } from '@/features/teacher-assignments/use-assignments';
import { teacherAssignmentsApi } from '@/features/teacher-assignments/teacher-assignments.api';
import * as api from '@/lib/api/client';
import { assignmentQueryKeys, statisticsQueryKeys } from '@/lib/query/keys';
import StatisticsReportScreen, { StatisticsReportView } from './StatisticsReportScreen';
import { downloadStatisticsCsv } from './statistics-csv';

vi.mock('@/components/ContinuumHeader', () => ({ default: () => null }));
vi.mock('./statistics-csv', () => ({ downloadStatisticsCsv: vi.fn() }));
vi.mock('./StatisticsAnswerContent', () => ({ default: ({ recipient, taskId }: { recipient?: string; taskId: string }) => <section aria-label="Ответ ученика" data-task={taskId}>{recipient ?? 'Условие задания'}</section> }));
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  return { useRouter: () => ({}), useSearchParams: () => new URLSearchParams(useSyncExternalStore((callback) => { window.addEventListener('popstate', callback); return () => window.removeEventListener('popstate', callback); }, () => window.location.search)) };
});
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const distribution = (counts: number[], pendingCount = 1): ScoreDistribution => ({ scoredCount: counts.reduce((a, b) => a + b, 0), pendingCount, buckets: counts.map((count, points) => ({ points, count, percentage: counts.reduce((a, b) => a + b, 0) ? Math.round(1000 * count / counts.reduce((a, b) => a + b, 0)) / 10 : null })) });
const summary = { studentCount: 3, finalCount: 1, automatic: { maxPoints: 2, scoredCount: 2, averagePoints: 0.5 }, extended: { maxPoints: 3, scoredCount: 1, averagePoints: 3 }, total: { maxPoints: 5, scoredCount: 1, averagePoints: 4 } };
const data: AssessmentStatistics = {
  versionId: id(1), workId: id(2), title: 'Магнитное поле', versionNumber: 2,
  classes: [{ id: id(3), classId: id(4), title: '11А', academicYear: 2026 }, { id: id(5), classId: id(6), title: '11Б', academicYear: 2026 }],
  tasks: [{ id: id(7), stableId: 'matching', title: 'Сила Лоренца', gradeBand: 'grade_10_11', topicPath: ['Магнетизм'], type: 'matching', maxPoints: 2, version: 1, excerpt: '', source: { provider: 'Школково' } }, { id: id(8), stableId: 'extended', title: 'Работа газа', gradeBand: 'grade_10_11', topicPath: ['МКТ'], type: 'extended', maxPoints: 3, version: 1, excerpt: '', source: { provider: 'Школково' } }],
  students: [
    { id: id(10), assignmentId: id(3), name: 'Иванов Иван', login: 'ivanov', scores: [{ state: 'scored', points: 1 }, { state: 'scored', points: 3 }], automaticPoints: 1, extendedPoints: 3, totalPoints: 4 },
    { id: id(11), assignmentId: id(5), name: 'Петров Пётр', login: 'petrov', scores: [{ state: 'scored', points: 0 }, { state: 'awaiting_review' }], automaticPoints: 0, extendedPoints: null, totalPoints: null },
    { id: id(12), assignmentId: id(5), name: 'Сидоров Семён', login: 'sidorov', scores: [{ state: 'in_progress' }, { state: 'no_photos' }], automaticPoints: null, extendedPoints: null, totalPoints: null },
  ],
  summary, distributions: [distribution([1, 1, 0]), distribution([0, 0, 0, 1], 2)],
  classResults: [{ assignmentId: id(3), summary: { ...summary, studentCount: 1 }, distributions: [distribution([0, 1, 0], 0), distribution([0, 0, 0, 1], 0)] }, { assignmentId: id(5), summary: { ...summary, studentCount: 2 }, distributions: [distribution([1, 0, 0]), distribution([0, 0, 0, 0], 2)] }],
};
beforeEach(() => {
  vi.mocked(downloadStatisticsCsv).mockClear();
  history.replaceState(null, '', '/teacher/statistics/test');
  const original = history.pushState.bind(history);
  vi.spyOn(history, 'pushState').mockImplementation((...args) => { original(...args); window.dispatchEvent(new PopStateEvent('popstate')); });
});
afterEach(async () => {
  cleanup();
  // Radix restores focus on the next tick; finish it before Vitest replaces the DOM realm.
  await new Promise((resolve) => setTimeout(resolve, 0));
  vi.restoreAllMocks();
});
const table = () => screen.getByRole('region', { name: 'Распределение учеников по баллам' });
it.each([
  ['assign', 'confirmed'], ['revoke', 'confirmed'], ['assign', 'lost'], ['revoke', 'lost'], ['assign', 'unknown version'],
])('blocks stale CSV and late responses after %s (%s)', async (operation, outcome) => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30000 } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>;
  const oneClass = { ...data, classes: data.classes.slice(1), students: data.students.slice(1), classResults: data.classResults.slice(1), summary: data.classResults[1].summary };
  const [before, after] = operation === 'assign' ? [oneClass, data] : [data, oneClass];
  const key = statisticsQueryKeys.report(data.versionId);
  const detail = statisticsQueryKeys.detail(data.versionId, id(7), id(11));
  const other = statisticsQueryKeys.report(id(99));
  cache.setQueryData(key, before);
  cache.setQueryData(detail, { answer: 'old' });
  cache.setQueryData(other, { title: 'Другая версия' });
  const picker = assignmentQueryKeys.prepare(data.workId, 2);
  const preview = assignmentQueryKeys.revocation(id(3));
  cache.setQueryData(picker, { saved: true });
  cache.setQueryData(preview, { versionId: data.versionId });
  if (outcome !== 'unknown version') cache.setQueryData(assignmentQueryKeys.list(), [before]);
  const oldRequest = Promise.withResolvers<AssessmentStatistics>();
  const pending = cache.fetchQuery({ queryKey: key, queryFn: () => oldRequest.promise, staleTime: 0 }).catch(() => undefined);
  const fresh = Promise.withResolvers<AssessmentStatistics>();
  vi.spyOn(api, 'apiRequestParsed').mockReturnValue(fresh.promise);
  const revoke = vi.spyOn(teacherAssignmentsApi, 'revoke').mockResolvedValue({ id: id(3), workId: data.workId, versionId: data.versionId });
  const assign = vi.spyOn(teacherAssignmentsApi, 'assign').mockResolvedValue({ versionId: data.versionId, versionNumber: 2, addedCount: 1 });
  if (outcome !== 'confirmed') {
    assign.mockRejectedValueOnce(new TypeError('response lost'));
    revoke.mockRejectedValueOnce(new api.ApiError(408, 'response lost'));
  }
  const { result } = renderHook(() => ({ assign: useAssignWork(data.workId), revoke: useRevokeAssignment(vi.fn()) }), { wrapper });
  await act(async () => {
    const request = operation === 'assign'
      ? result.current.assign.mutateAsync({ requestId: id(20), selection: { kind: 'version', number: 2 }, classes: [{ id: id(4), rosterHash: 'a'.repeat(64) }] })
      : result.current.revoke.mutateAsync({ id: id(3), input: { expectedRecipientsHash: 'b'.repeat(64) } });
    if (outcome === 'confirmed') await request;
    else await expect(request).rejects.toThrow('response lost');
  });
  history.replaceState(null, '', '/teacher/statistics/test?view=students');
  render(<StatisticsReportScreen id={data.versionId} />, { wrapper });
  expect(screen.queryByRole('button', { name: /Скачать CSV/ })).not.toBeInTheDocument();
  expect(cache.getQueryData(detail)).toBeUndefined();
  expect(cache.getQueryData(assignmentQueryKeys.list())).toBeUndefined();
  if (outcome !== 'confirmed') {
    expect(cache.getQueryData(picker)).toEqual({ saved: true });
    expect(cache.getQueryData(preview)).toEqual({ versionId: data.versionId });
  }
  if (outcome !== 'unknown version') expect(cache.getQueryData(other)).toEqual({ title: 'Другая версия' });
  fresh.resolve(after);
  const download = await screen.findByRole('button', { name: /Скачать CSV/ });
  await act(async () => { oldRequest.resolve(before); await pending; });
  expect(cache.getQueryData(key)).toEqual(after);
  fireEvent.click(download);
  expect(downloadStatisticsCsv).toHaveBeenCalledWith(after, after.students, undefined);
});
it.each(['confirmed', 'lost'])('withholds a corrected report and CSV until fresh totals arrive, including late reads (%s)', async (outcome) => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30000 } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>;
  const key = statisticsQueryKeys.report(data.versionId);
  const previous = structuredClone(data);
  previous.students[0].automaticPoints = 0;
  previous.students[0].scores[0] = { state: 'scored', points: 0 };
  cache.setQueryData(key, previous);
  const slow = Promise.withResolvers<AssessmentStatistics>();
  const oldRead = cache.fetchQuery({ queryKey: key, queryFn: () => slow.promise, staleTime: 0 }).catch(() => undefined);
  const fresh = Promise.withResolvers<AssessmentStatistics>();
  vi.spyOn(api, 'apiRequestParsed').mockReturnValue(fresh.promise);
  const correction = vi.spyOn(teacherBankApi, 'correct').mockResolvedValue({ added: 0, updated: 1, unchanged: 0, taskIds: [id(7)] });
  if (outcome === 'lost') correction.mockRejectedValueOnce(new TypeError('response lost'));
  const { result } = renderHook(useCorrectBankTask, { wrapper });
  await act(async () => {
    const write = result.current.mutateAsync({ id: id(7), importId: id(14), expectedVersion: 1 });
    if (outcome === 'lost') await expect(write).rejects.toThrow('response lost');
    else await write;
  });
  history.replaceState(null, '', '/teacher/statistics/test?view=students');
  render(<StatisticsReportScreen id={data.versionId} />, { wrapper });
  expect(screen.queryByRole('button', { name: /Скачать CSV/ })).not.toBeInTheDocument();
  await act(async () => { slow.resolve(previous); await oldRead; });
  expect(cache.getQueryData(key)).toBeUndefined();
  expect(screen.queryByRole('button', { name: /Скачать CSV/ })).not.toBeInTheDocument();
  fresh.resolve(data);
  fireEvent.click(await screen.findByRole('button', { name: /Скачать CSV/ }));
  expect(downloadStatisticsCsv).toHaveBeenCalledWith(data, data.students, undefined);
});

it('blocks a click in an already mounted report as soon as revocation is confirmed', async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30000 } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>;
  cache.setQueryData(statisticsQueryKeys.report(data.versionId), data);
  vi.spyOn(teacherAssignmentsApi, 'revoke').mockResolvedValue({ id: id(3), workId: data.workId, versionId: data.versionId });
  vi.spyOn(api, 'apiRequestParsed').mockRejectedValue(new api.ApiError(503, 'Нет связи'));
  const { result } = renderHook(() => useRevokeAssignment(vi.fn()), { wrapper });
  history.replaceState(null, '', '/teacher/statistics/test?view=students');
  render(<StatisticsReportScreen id={data.versionId} />, { wrapper });
  const download = screen.getByRole('button', { name: /Скачать CSV/ });
  await act(async () => {
    await result.current.mutateAsync({ id: id(3), input: { expectedRecipientsHash: 'b'.repeat(64) } });
    fireEvent.click(download);
  });
  expect(downloadStatisticsCsv).not.toHaveBeenCalled();
  expect(await screen.findByText('Нет связи')).toBeVisible();
  expect(screen.queryByRole('button', { name: /Скачать CSV/ })).not.toBeInTheDocument();
});
it('exports all filtered students across pages, respecting class, search, task and score; disables empty export', () => {
  const students = [...Array.from({ length: 25 }, (_, index) => ({ ...data.students[0], id: id(100 + index), name: `Иванов ${String(index + 1).padStart(2, '0')}` })), ...data.students.slice(1)];
  render(<StatisticsReportView data={{ ...data, students }} />);
  fireEvent.click(screen.getByRole('button', { name: 'По ученикам' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Класс' }), { target: { value: id(3) } });
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск ученика' }), { target: { value: 'Иванов' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Задание' }), { target: { value: id(7) } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Полученный балл' }), { target: { value: '1' } });
  expect(within(screen.getByRole('region', { name: 'Баллы учеников по заданиям' })).getAllByRole('button', { name: /^Выделить строку/ })).toHaveLength(20);
  fireEvent.click(screen.getByRole('button', { name: /Скачать CSV/ }));
  expect(downloadStatisticsCsv).toHaveBeenCalledWith(expect.anything(), students.slice(0, 25), id(7));
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск ученика' }), { target: { value: 'нет ученика' } });
  expect(screen.getByRole('button', { name: /Скачать CSV/ })).toBeDisabled();
  expect(screen.queryByText(/Прокрутите таблицу вправо/)).not.toBeInTheDocument();
});
it('uses one real table with stable point headers, mixed maxima and distinct pending counts', () => {
  const numberTask = { ...data.tasks[0], maxPoints: 1 };
  render(<StatisticsReportView data={{ ...data, tasks: [numberTask, data.tasks[1]] }} />);
  const grid = within(table());
  for (const label of ['0 баллов', '1 балл', '2 балла', '3 балла']) {
    const heading = grid.getByRole('columnheader', { name: label });
    expect(heading).toBeVisible();
    // The button name follows its visible text, which is abbreviated on a phone.
    const sort = within(heading).getByRole('button');
    expect(sort).not.toHaveAttribute('aria-label');
    expect(sort).toHaveAccessibleName(new RegExp(label));
  }
  const row = grid.getByRole('row', { name: /Сила Лоренца/ });
  expect(within(row).getAllByText('—')).toHaveLength(2);
  expect(within(row).getByRole('button', { name: 'Сила Лоренца: учтено 2 / 3' })).toBeVisible();
  expect(within(row).getByRole('button', { name: 'Сила Лоренца: без результата 1' })).toBeVisible();
  expect(screen.queryByText('Позиции соответствия')).not.toBeInTheDocument();
});
it('switches percentage to actual student counts without changing denominators and keeps it in the URL', () => {
  render(<StatisticsReportView data={data} />);
  const button = screen.getByRole('button', { name: /^Сила Лоренца: 1 балл,/ });
  expect(button).toHaveTextContent('50%');
  fireEvent.change(screen.getByRole('combobox', { name: 'Формат значений' }), { target: { value: 'count' } });
  expect(button).toHaveTextContent(/^1$/);
  expect(screen.getByText('Количество учеников с каждым баллом по заданию.')).toBeVisible();
  expect(screen.queryByText('Проценты — среди учеников с результатом по заданию.')).not.toBeInTheDocument();
  expect(window.location.search).toContain('unit=count');
  fireEvent.change(screen.getByRole('combobox', { name: 'Класс' }), { target: { value: id(3) } });
  expect(screen.getByRole('button', { name: 'Сила Лоренца: учтено 1 / 1' })).toBeVisible();
});
it('opens a task condition from the matrix header without changing filters or trial answers', async () => {
  history.replaceState(null, '', `/teacher/statistics/test?view=students&class=${id(3)}&task=${id(7)}&score=1&listSearch=МКТ&listClass=${id(4)}`);
  render(<StatisticsReportView data={data} />);
  const before = location.search;
  const origin = screen.getByRole('button', { name: 'Условие задания 1: Сила Лоренца' });
  origin.focus(); fireEvent.click(origin);
  expect(within(screen.getByRole('dialog')).getByText('Условие задания')).toBeVisible();
  expect(location.search).toBe(before);
  fireEvent.keyDown(document, { key: 'Escape' });
  await waitFor(() => expect(origin).toHaveFocus());
  const back = new URL(screen.getByRole('link', { name: '← Статистика работ' }).getAttribute('href')!, 'http://localhost');
  expect(back.pathname).toBe('/teacher/statistics');
  expect(back.searchParams.get('search')).toBe('МКТ');
  expect(back.searchParams.get('class')).toBe(id(4));
});
it('opens the selected group on the right, drills into a real answer and restores focus after closing', async () => {
  render(<StatisticsReportView data={data} />);
  const origin = screen.getByRole('button', { name: /^Сила Лоренца: 1 балл,/ });
  origin.focus(); fireEvent.click(origin);
  const drawer = screen.getByRole('dialog');
  expect(window.location.search).not.toContain('view=students');
  expect(within(drawer).getByRole('button', { name: /Иванов Иван/ })).toBeVisible();
  expect(within(drawer).queryByRole('button', { name: /Петров/ })).not.toBeInTheDocument();
  fireEvent.click(within(drawer).getByRole('button', { name: /Иванов Иван/ }));
  expect(within(drawer).getByRole('region', { name: 'Ответ ученика' })).toHaveTextContent(id(10));
  fireEvent.click(within(drawer).getByRole('button', { name: 'К списку учеников' }));
  expect(within(drawer).getByRole('button', { name: /Иванов Иван/ })).toBeVisible();
  fireEvent.keyDown(document, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(() => expect(origin).toHaveFocus());
});
it('moves from a group to a filtered matrix and keeps only the selected task column', () => {
  render(<StatisticsReportView data={data} />);
  fireEvent.click(screen.getByRole('button', { name: /^Сила Лоренца: 1 балл,/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Открыть в таблице учеников' }));
  expect(window.location.search).toContain('view=students');
  expect(window.location.search).toContain('score=1');
  const matrix = screen.getByRole('region', { name: 'Баллы учеников по заданиям' });
  expect(within(matrix).getByText('Иванов Иван')).toBeVisible();
  expect(within(matrix).queryByText('Петров Пётр')).not.toBeInTheDocument();
  expect(within(matrix).getAllByRole('columnheader')).toHaveLength(6);
});
it('keeps an unreviewed/no-photo group separate from zero and transfers its filter to the matrix', () => {
  render(<StatisticsReportView data={data} />);
  fireEvent.click(screen.getByRole('button', { name: 'Работа газа: без результата 2' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText('Ожидает проверки')).toBeVisible();
  expect(within(dialog).getByText('Нет фото')).toBeVisible();
  expect(within(dialog).queryByText('Иванов Иван')).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Открыть в таблице учеников' }));
  expect(window.location.search).toContain('result=pending');
  expect(screen.getByRole('combobox', { name: 'Полученный балл' })).toHaveValue('pending');
  expect(screen.getByText('Петров Пётр')).toBeVisible();
  expect(screen.queryByText('Иванов Иван')).not.toBeInTheDocument();
});
it('uses the same score columns for class comparison and retains the two-part summary', () => {
  render(<StatisticsReportView data={data} />);
  fireEvent.click(screen.getByRole('button', { name: 'Сравнение классов' }));
  const comparison = screen.getByRole('region', { name: 'Распределение баллов по классам' });
  expect(within(comparison).getByRole('row', { name: /11А/ })).toBeVisible();
  expect(within(comparison).getByRole('columnheader', { name: '3 балла' })).toBeVisible();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Найти класс' }), { target: { value: '11А' } });
  expect(within(comparison).queryByRole('row', { name: /11Б/ })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Сравнение классов' }), { target: { value: '' } });
  expect(screen.getByRole('columnheader', { name: 'Общий итог' })).toBeVisible();
  expect(screen.getByRole('row', { name: /11Б/ })).toBeVisible();
});
it('searches and sorts compact rows, restores URL state and resets empty searches', () => {
  render(<StatisticsReportView data={data} />);
  fireEvent.click(screen.getByRole('button', { name: 'Задание' }));
  expect(within(table()).getAllByRole('row')[2]).toHaveTextContent('Работа газа');
  expect(window.location.search).toContain('sort=title');
  fireEvent.change(screen.getByRole('searchbox', { name: 'Найти задание' }), { target: { value: 'нет такой задачи' } });
  expect(screen.getByText('По этим фильтрам ничего не найдено.')).toBeVisible();
  expect(screen.queryByText(/Прокрутите таблицу вправо/)).not.toBeInTheDocument();
  expect(screen.queryByText('Проценты — среди учеников с результатом по заданию.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Сбросить поиск' }));
  expect(within(table()).getAllByRole('row')).toHaveLength(4);
  history.replaceState(null, '', `/teacher/statistics/test?view=students&class=${id(5)}&task=${id(8)}&result=pending&unit=count`);
  fireEvent(window, new PopStateEvent('popstate'));
  expect(screen.getByRole('combobox', { name: 'Класс' })).toHaveValue(id(5));
  expect(screen.getByRole('combobox', { name: 'Полученный балл' })).toHaveValue('pending');
  expect(screen.getByText('Петров Пётр')).toBeVisible();
});
it('shows all supported point levels instead of silently truncating tasks above three points', () => {
  render(<StatisticsReportView data={{ ...data, tasks: [{ ...data.tasks[0], maxPoints: 5 }, data.tasks[1]], distributions: [distribution([1, 0, 0, 0, 0, 1]), data.distributions[1]] }} />);
  expect(within(table()).getByRole('columnheader', { name: '5 баллов' })).toBeVisible();
});
it('keeps all thirty-six task columns, compact profile names and numbered headers with maxima with three pinned totals', () => {
  const tasks = Array.from({ length: 36 }, (_, index) => ({ ...data.tasks[0], maxPoints: index % 5 + 1, id: id(200 + index), title: `Задание ${index + 1}` }));
  const student = { ...data.students[0], name: 'Анна Мария Петровна Иванова-Смирнова', displayName: 'Иванова-Смирнова Анна Мария', scores: tasks.map(() => ({ state: 'scored' as const, points: 1 })) };
  history.replaceState(null, '', '/teacher/statistics/test?view=students');
  render(<StatisticsReportView data={{ ...data, tasks, students: [student] }} />);
  const grid = within(screen.getByRole('region', { name: 'Баллы учеников по заданиям' }));
  expect(grid.getAllByRole('columnheader')).toHaveLength(41);
  expect(grid.getByRole('rowheader', { name: /Иванова-Смирнова/ })).toHaveTextContent('Иванова-Смирнова Анна Мария');
  expect(grid.getByRole('rowheader', { name: /Иванова-Смирнова/ })).not.toHaveTextContent('Петровна');
  const nameButton = grid.getByRole('button', { name: `Выделить строку: ${student.displayName}` });
  expect(nameButton).toHaveAttribute('title', student.name);
  expect(nameButton).toHaveAccessibleDescription(student.name);
  const lastTask = grid.getByRole('button', { name: 'Условие задания 36: Задание 36' });
  expect(lastTask).toHaveTextContent(/^36$/);
  const maxima = grid.getByRole('rowheader', { name: 'Баллов' }).closest('tr')!;
  expect(within(maxima).getAllByRole('cell').map(cell => cell.textContent)).toEqual(tasks.map(task => String(task.maxPoints)));
  expect(grid.getByRole('columnheader', { name: 'Класс' })).toHaveAttribute('rowspan', '2');
  expect(grid.getByRole('cell', { name: '11А' })).toBeVisible();
  expect(grid.getAllByText('Баллов')).toHaveLength(1);
  expect(grid.getAllByText('№ задания')).toHaveLength(1);
  expect(lastTask).toHaveAccessibleDescription('Максимум: 1');
  expect(grid.getByRole('button', { name: `${student.name}, задание 35: 1 из 5` })).toHaveTextContent(/^1$/);
  expect(grid.queryByText('из 2')).not.toBeInTheDocument();
  const totals = ['Тест', 'Решения', 'Итог'].map((name) => grid.getByRole('columnheader', { name }));
  expect(totals.map((header) => header.style.right)).toEqual(['168px', '84px', '0px']);
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск ученика' }), { target: { value: 'Петровна' } });
  expect(grid.getByRole('rowheader', { name: /Иванова-Смирнова/ })).toBeVisible();
});

it('opens the condition by task number and preserves score-cell drilldown and numeric search', () => {
  render(<StatisticsReportView data={data} />);
  const grid = within(table());
  fireEvent.click(grid.getByRole('button', { name: 'Открыть условие задания 2: Работа газа' }));
  expect(screen.getByRole('dialog')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть подробности' }));
  fireEvent.change(screen.getByRole('searchbox', { name: 'Найти задание' }), { target: { value: '№ 2' } });
  expect(grid.queryByRole('button', { name: /Открыть условие задания 1:/ })).not.toBeInTheDocument();
  expect(grid.getByRole('button', { name: 'Открыть условие задания 2: Работа газа' })).toBeVisible();
});

it('uses the first Escape to collapse a long task title and the next to dismiss its drawer', async () => {
  const media = window.matchMedia('(max-width: 800px)');
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ ...media, matches: query === '(max-width: 800px)' }));
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return new DOMRect(0, 0, this.dataset.title ? 340 : 80, 24);
  });
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(180);
  render(<StatisticsReportView data={data} />);
  const origin = screen.getByRole('button', { name: 'Открыть условие задания 1: Сила Лоренца' });
  origin.focus();
  fireEvent.click(origin);
  const dialog = screen.getByRole('dialog', { name: 'Сила Лоренца' });
  const toggle = within(dialog).getByRole('button', { name: 'Показать полное название' });
  fireEvent.click(toggle);
  fireEvent.keyDown(toggle, { key: 'Escape' });
  expect(dialog).toBeVisible();
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(toggle).toHaveFocus();
  fireEvent.keyDown(toggle, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(() => expect(origin).toHaveFocus());
});

it('pages through one student’s answers and restores the original matrix cell', async () => {
  history.replaceState(null, '', '/teacher/statistics/test?view=students');
  render(<StatisticsReportView data={data} />);
  const name = screen.getByRole('button', { name: 'Выделить строку: Иванов Иван' });
  fireEvent.click(name);
  expect(name).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(name);
  expect(name).toHaveAttribute('aria-pressed', 'false');
  const origin = screen.getByRole('button', { name: 'Иванов Иван, задание 1: 1 из 2' });
  fireEvent.click(origin);
  const panel = within(screen.getByRole('dialog'));
  const previous = panel.getByRole('button', { name: 'Предыдущее задание' });
  const next = panel.getByRole('button', { name: 'Следующее задание' });
  expect(previous).toHaveAttribute('aria-disabled', 'true');
  next.focus();
  fireEvent.click(next);
  const answer = panel.getByRole('region', { name: 'Ответ ученика' });
  expect(answer).toHaveTextContent(id(10));
  expect(answer).toHaveAttribute('data-task', id(8));
  expect(next).toHaveFocus();
  expect(next).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(next);
  expect(answer).toHaveAttribute('data-task', id(8));
  fireEvent.click(previous);
  expect(panel.getByRole('region', { name: 'Ответ ученика' })).toHaveAttribute('data-task', id(7));
  fireEvent.keyDown(document, { key: 'Escape' });
  await waitFor(() => expect(origin).toHaveFocus());
  expect(name).toHaveAttribute('aria-pressed', 'true');
  expect(location.search).toBe('?view=students');
});

it('marks only the remaining scroll edges and shows the selected task from the start', () => {
  history.replaceState(null, '', '/teacher/statistics/test?view=students');
  render(<StatisticsReportView data={data} />);
  const pane = screen.getByRole('region', { name: 'Баллы учеников по заданиям' });
  expect(pane).not.toHaveAttribute('data-left');
  expect(pane).not.toHaveAttribute('data-right');
  Object.defineProperties(pane, { scrollWidth: { value: 820 }, clientWidth: { value: 320 } });
  fireEvent.scroll(pane);
  expect(pane).toHaveAttribute('data-right');
  expect(pane).not.toHaveAttribute('data-left');
  pane.scrollLeft = 220;
  fireEvent.scroll(pane);
  expect(pane).toHaveAttribute('data-left');
  expect(pane).toHaveAttribute('data-right');
  pane.scrollLeft = 499.6;
  fireEvent.scroll(pane);
  expect(pane).not.toHaveAttribute('data-right');
  fireEvent.change(screen.getByRole('combobox', { name: 'Задание' }), { target: { value: id(8) } });
  expect(pane.scrollLeft).toBe(0);
  expect(pane).not.toHaveAttribute('data-left');
  expect(within(pane).getByRole('button', { name: 'Условие задания 2: Работа газа' })).toBeVisible();
});
