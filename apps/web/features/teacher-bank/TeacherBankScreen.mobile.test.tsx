import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { teacherBankQueryKeys } from '@/lib/query/keys';
import { teacherBankApi } from './teacher-bank.api';
import TeacherBankScreen from './TeacherBankScreen';

vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  const subscribe = (listener: () => void) => {
    window.addEventListener('popstate', listener);
    return () => window.removeEventListener('popstate', listener);
  };
  return { useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => location.search)) };
});
vi.mock('@/components/ContinuumHeader', () => ({ default: () => null }));
vi.mock('./teacher-bank.api', () => ({ teacherBankApi: { list: vi.fn(), view: vi.fn() } }));

const id = '00000000-0000-4000-8000-000000000001';
const empty = { tasks: [], total: 0, topics: [], topicPaths: [], pageSize: 50 };
const task = { id, stableId: 'gas', title: 'Давление газа', gradeBand: 'grade_10_11' as const,
  topicPath: ['МКТ'], type: 'short_number' as const, maxPoints: 1, source: { provider: 'Авторское' }, version: 1, excerpt: 'Газ' };
const list = vi.mocked(teacherBankApi.list);
function open(mobile = true, cached?: Awaited<ReturnType<typeof teacherBankApi.list>>) {
  const media = window.matchMedia('(max-width: 800px)');
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ ...media, matches: mobile && query === '(max-width: 800px)' }));
  history.replaceState(null, '', '/teacher/bank?search=gas&task=' + id);
  const replace = history.replaceState.bind(history);
  vi.spyOn(history, 'replaceState').mockImplementation((data, unused, url) => {
    replace(data, unused, url);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (cached) client.setQueryData(teacherBankQueryKeys.list({ search: 'gas', topic: '', gradeBand: 'grade_10_11', page: 1 }), cached);
  render(<QueryClientProvider client={client}><TeacherBankScreen /></QueryClientProvider>);
  return within(screen.getByRole('region', { name: 'Просмотр задания' }));
}
afterEach(() => { cleanup(); list.mockReset(); vi.mocked(teacherBankApi.view).mockReset(); vi.restoreAllMocks(); });

it('offers a retry in the mobile reader and opens the linked task once the list recovers', async () => {
  list.mockRejectedValueOnce(new Error('Банк недоступен')).mockResolvedValueOnce({ ...empty, total: 1, tasks: [task] });
  vi.mocked(teacherBankApi.view).mockRejectedValueOnce(new Error('Ошибка условия'));
  const reader = open();
  expect(await reader.findByRole('alert')).toHaveTextContent('Банк недоступен');
  expect(reader.queryByText('Выберите задачу слева')).not.toBeInTheDocument();
  expect(new URLSearchParams(location.search).get('task')).toBe(id);
  expect(teacherBankApi.view).not.toHaveBeenCalled();
  fireEvent.click(reader.getByRole('button', { name: 'Повторить' }));
  expect(await reader.findByRole('heading', { name: 'Давление газа' })).toBeVisible();
  expect(list).toHaveBeenCalledTimes(2);
  expect(teacherBankApi.view).toHaveBeenCalledWith(id, undefined);
  expect(new URLSearchParams(location.search).get('task')).toBe(id);
});

it('can leave a failed mobile deep link without losing the search or retrying implicitly', async () => {
  list.mockRejectedValueOnce(new Error('Банк недоступен'));
  const reader = open();
  await screen.findByText('Банк недоступен');
  fireEvent.click(reader.getByRole('button', { name: 'К списку' }));
  expect(location.search).toBe('?search=gas');
  expect(screen.getByRole('heading', { name: 'Банк заданий' })).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Повторить' })).toBeEnabled();
  expect(list).toHaveBeenCalledOnce();
  expect(teacherBankApi.view).not.toHaveBeenCalled();
});

it('returns an empty successful deep link to the filtered list without fetching a missing task', async () => {
  list.mockResolvedValueOnce(empty);
  open();
  await waitFor(() => expect(location.search).toBe('?search=gas'));
  const heading = screen.getByRole('heading', { name: 'Ничего не найдено' });
  expect(heading.closest('main')?.parentElement?.className).not.toContain('viewing');
  expect(screen.getByRole('button', { name: 'Сбросить фильтры' })).toBeEnabled();
  expect(teacherBankApi.view).not.toHaveBeenCalled();
});

it('keeps a single list error and retry in the desktop sidebar', async () => {
  list.mockRejectedValueOnce(new Error('Банк недоступен'));
  const reader = open(false);
  expect(await screen.findByRole('alert')).toHaveTextContent('Банк недоступен');
  expect(screen.getByRole('button', { name: 'Повторить' })).toBeVisible();
  expect(reader.queryByRole('alert')).not.toBeInTheDocument();
  expect(new URLSearchParams(location.search).get('task')).toBe(id);
});

it.each([empty, { ...empty, total: 1, tasks: [{ ...task, id: '00000000-0000-4000-8000-000000000002' }] }])(
  'preserves the deep link after a failed refresh with $total unrelated cached tasks', async cached => {
    list.mockRejectedValueOnce(new Error('Банк недоступен'));
    vi.mocked(teacherBankApi.view).mockRejectedValueOnce(new Error('Другое задание'));
    const reader = open(true, cached);
    await screen.findByText('Банк недоступен');
    expect(new URLSearchParams(location.search).get('task')).toBe(id);
    expect(teacherBankApi.view).not.toHaveBeenCalled();
    expect(reader.getByRole('button', { name: 'Повторить' })).toBeEnabled();
  },
);
