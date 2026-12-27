import { useQuery } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { usePathname, useRouter } from 'next/navigation';
import { useLayoutEffect, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '@/lib/auth/client';
import { createQueryClient } from '@/lib/query/query-client';
import { authQueryKeys, studentLibraryQueryKeys, studentWorkQueryKeys } from '@/lib/query/keys';
import { renderWithQueryClient } from '@/test/render-with-query-client';
import RoleGuard from './RoleGuard';
import { useAuthSession } from './useAuthSession';

vi.mock('next/navigation', () => ({ usePathname: vi.fn(), useRouter: vi.fn() }));
vi.mock('@/lib/auth/client', () => ({ authApi: { getSession: vi.fn() } }));

const first = { user: { id: 'a', name: 'Анна', login: 'student-a', role: 'student' as const } };
const next = { user: { ...first.user, id: 'b', name: 'Борис', login: 'student-b' } };
const libraryKey = studentLibraryQueryKeys.all();
const workKey = studentWorkQueryKeys.list();
const replace = vi.fn();

async function openStudentPage() {
  const commits: string[] = [];
  const read = vi.fn().mockResolvedValueOnce('library-a').mockResolvedValue('library-b');
  function Content() {
    const session = useAuthSession();
    const library = useQuery({ queryKey: libraryKey, queryFn: read });
    const [draft, setDraft] = useState('');
    const text = `${session.data?.user.id} / ${library.data}`;
    useLayoutEffect(() => { commits.push(text); }, [text]);
    return <><span>{text}</span><input aria-label="Ответ" value={draft} onChange={event => setDraft(event.target.value)} /></>;
  }
  const page = () => <RoleGuard requiredRole="student"><Content /></RoleGuard>;
  const { queryClient, rerender } = renderWithQueryClient(page());
  await screen.findByText('a / library-a');
  queryClient.setQueryData(workKey, ['work-a']);
  return { queryClient, commits, read, navigate: () => rerender(page()) };
}

describe('RoleGuard account isolation with a shared QueryClient', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(usePathname).mockReturnValue('/student');
    vi.mocked(useRouter).mockReturnValue({ replace } as never);
    vi.mocked(authApi.getSession).mockResolvedValue(first);
  });

  it.each([first, next, null])('verifies a newly mounted guard before exposing any cached screen (%#)', async (cached) => {
    const cache = createQueryClient();
    cache.setQueryData(authQueryKeys.session(), cached);
    cache.setQueryData(libraryKey, 'library-a');
    const pending = Promise.withResolvers<typeof next>();
    vi.mocked(authApi.getSession).mockReturnValueOnce(pending.promise);
    const commits: string[] = [];
    function Library() {
      const library = useQuery({ queryKey: libraryKey, queryFn: async () => 'library-b' });
      useLayoutEffect(() => { if (library.data) commits.push(library.data); }, [library.data]);
      return <span>{library.data}</span>;
    }
    renderWithQueryClient(<RoleGuard requiredRole="student"><Library /></RoleGuard>, { queryClient: cache });
    expect(screen.getByText('Проверка доступа…')).toBeVisible();
    expect(commits).toEqual([]);
    await act(async () => { pending.resolve(next); });
    await screen.findByText('library-b');
    expect(commits).toEqual(['library-b']);
    expect(authApi.getSession).toHaveBeenCalledOnce();
    expect(replace).not.toHaveBeenCalled();
  });

  it('does not mount the next student with the previous student’s fresh data', async () => {
    const { queryClient, commits, read } = await openStudentPage();
    const pending = Promise.withResolvers<string>();
    const staleKey = studentWorkQueryKeys.detail('old');
    const oldRequest = queryClient.prefetchQuery({ queryKey: staleKey, queryFn: () => pending.promise });
    const mutation = queryClient.getMutationCache().build(queryClient, { mutationFn: async () => 'private' });
    await mutation.execute(undefined);
    await act(async () => { queryClient.setQueryData(authQueryKeys.session(), next); });
    await screen.findByText('b / library-b');
    pending.resolve('stale response');
    await oldRequest;
    expect(commits).not.toContain('b / library-a');
    expect(queryClient.getQueryData(staleKey)).toBeUndefined();
    expect(queryClient.getQueryData(workKey)).toBeUndefined();
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
    expect(read).toHaveBeenCalledTimes(2);
    expect(authApi.getSession).toHaveBeenCalledOnce();
  });

  it('hides the library while verifying a returning tab', async () => {
    const { read } = await openStudentPage();
    const pending = Promise.withResolvers<typeof first>();
    vi.mocked(authApi.getSession).mockReturnValueOnce(pending.promise);
    fireEvent(window, new Event('visibilitychange'));
    await screen.findByText('Проверка доступа…');
    expect(screen.getByText('a / library-a')).not.toBeVisible();
    await act(async () => { pending.resolve(first); });
    await waitFor(() => expect(screen.getByText('a / library-a')).toBeVisible());
    expect(read).toHaveBeenCalledOnce();
    expect(authApi.getSession).toHaveBeenCalledTimes(2);
  });

  it('keeps the same editor visible through focus verification and a network failure', async () => {
    vi.mocked(usePathname).mockReturnValue('/student/works/current');
    const { queryClient } = await openStudentPage();
    const input = screen.getByLabelText('Ответ');
    fireEvent.change(input, { target: { value: '42' } });
    const pending = Promise.withResolvers<typeof first>();
    vi.mocked(authApi.getSession).mockReturnValueOnce(pending.promise);
    fireEvent(window, new Event('visibilitychange'));
    await waitFor(() => expect(authApi.getSession).toHaveBeenCalledTimes(2));
    expect(input).toBeVisible();
    await act(async () => { pending.reject(new Error('offline')); });
    await waitFor(() => expect(queryClient.getQueryState(authQueryKeys.session())?.status).toBe('error'));
    expect(input).toBeVisible();
    expect(input).toHaveValue('42');
    expect(replace).not.toHaveBeenCalled();
  });

  it('checks a fresh session once on tab return and clears private data after sign-out elsewhere', async () => {
    const { queryClient } = await openStudentPage();
    vi.mocked(authApi.getSession).mockResolvedValue(null);
    fireEvent(window, new Event('visibilitychange'));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
    expect(screen.queryByText('a / library-a')).not.toBeInTheDocument();
    expect(queryClient.getQueryData(libraryKey)).toBeUndefined();
    expect(queryClient.getQueryData(workKey)).toBeUndefined();
    expect(queryClient.getQueryData(authQueryKeys.session())).toBeNull();
    expect(authApi.getSession).toHaveBeenCalledTimes(2);
  });

  it('does not extend an expired editor session to another work', async () => {
    vi.mocked(usePathname).mockReturnValue('/student/works/current');
    const { queryClient, navigate } = await openStudentPage();
    await act(async () => { queryClient.setQueryData(authQueryKeys.session(), null); });
    await screen.findByText('undefined / library-a');
    const another = '/student/works/00000000-0000-4000-8000-000000000002';
    vi.mocked(usePathname).mockReturnValue(another);
    navigate();
    expect(screen.queryByLabelText('Ответ')).not.toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith(`/login?returnTo=${encodeURIComponent(another)}`);
    expect(queryClient.getQueryData(workKey)).toBeUndefined();
  });

  it('keeps a mounted draft through expiry and same-user recovery but not through an account change', async () => {
    vi.mocked(usePathname).mockReturnValue('/student/works/current');
    const { queryClient, commits, read } = await openStudentPage();
    fireEvent.change(screen.getByLabelText('Ответ'), { target: { value: '42' } });
    await act(async () => { queryClient.setQueryData(authQueryKeys.session(), null); });
    await screen.findByText('undefined / library-a');
    expect(screen.getByLabelText('Ответ')).toHaveValue('42');
    await act(async () => { queryClient.setQueryData(authQueryKeys.session(), first); });
    await screen.findByText('a / library-a');
    expect(screen.getByLabelText('Ответ')).toHaveValue('42');
    expect(read).toHaveBeenCalledOnce();
    await act(async () => { queryClient.setQueryData(authQueryKeys.session(), null); });
    await screen.findByText('undefined / library-a');
    await act(async () => { queryClient.setQueryData(authQueryKeys.session(), next); });
    await screen.findByText('b / library-b');
    expect(screen.getByLabelText('Ответ')).toHaveValue('');
    expect(commits).not.toContain('b / library-a');
    expect(replace).not.toHaveBeenCalled();
  });
});
