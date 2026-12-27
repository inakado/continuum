import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { authQueryKeys } from '@/lib/query/keys';
import { authApi } from '@/lib/auth/client';
import { createQueryClient } from '@/lib/query/query-client';
import { WriteOwnerContext } from '@/lib/api/write-owner';
import { useAuthLogout } from './useAuthLogout';
import { readReportSearch, reportSearchKey, writeReportSearch } from '@/lib/assessment/report-search';

vi.mock('next/navigation', () => ({ useRouter: vi.fn() }));
vi.mock('@/lib/auth/client', () => ({ authApi: { signOut: vi.fn() } }));

describe('useAuthLogout', () => {
  const replace = vi.fn();

  beforeEach(() => {
    replace.mockReset();
    vi.mocked(useRouter).mockReturnValue({ replace } as never);
    vi.mocked(authApi.signOut).mockReset();
  });

  it('clears private data and redirects to recovery without rejecting on sign-out failure', async () => {
    const key = reportSearchKey('teacher', 'report');
    localStorage.setItem('continuum:answer-draft:old', 'legacy');
    writeReportSearch(key, 'Фамилия');
    expect(readReportSearch(key)).toBe('Фамилия');
    const queryClient = createQueryClient();
    queryClient.setQueryData(['private'], { value: true });
    vi.mocked(authApi.signOut).mockRejectedValue(new Error('offline'));
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <WriteOwnerContext value={{ userId: 'original', onMismatch: vi.fn() }}>{children}</WriteOwnerContext>
      </QueryClientProvider>
    );
    const { result } = renderHook(() => useAuthLogout(), { wrapper });

    await act(() => result.current());
    expect(authApi.signOut).toHaveBeenCalledWith('original');

    expect(queryClient.getQueryData(['private'])).toBeUndefined();
    expect(replace).toHaveBeenCalledWith('/login?logout=unconfirmed');
    expect(readReportSearch(key)).toBe('');
    expect(localStorage.getItem('continuum:answer-draft:old')).toBeNull();
  });

  it('keeps the new account intact when the previous logout fails late', async () => {
    const cache = createQueryClient();
    const pending = Promise.withResolvers<never>();
    vi.mocked(authApi.signOut).mockReturnValueOnce(pending.promise);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={cache}>{children}</QueryClientProvider>
    );
    const hook = renderHook(() => useAuthLogout(), { wrapper });
    const logout = hook.result.current('previous');
    hook.unmount();
    cache.setQueryData(authQueryKeys.session(), { user: { id: 'next' } });
    cache.setQueryData(['private'], 'new data');
    pending.reject(new ApiError(412, 'Аккаунт изменился.', 'SESSION_USER_CHANGED'));
    expect(await logout).toBe(false);
    expect(cache.getQueryData(['private'])).toBe('new data');
    expect(replace).not.toHaveBeenCalled();
  });

  it('returns to the normal login screen after successful sign-out', async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(['private'], { value: true });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <WriteOwnerContext value={{ userId: 'original', onMismatch: vi.fn() }}>{children}</WriteOwnerContext>
      </QueryClientProvider>
    );
    const { result } = renderHook(() => useAuthLogout(), { wrapper });
    await act(() => result.current());
    expect(authApi.signOut).toHaveBeenCalledWith('original');
    expect(replace).toHaveBeenCalledWith('/login');
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });
});
