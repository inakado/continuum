import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { authQueryKeys } from '@/lib/query/keys';
import { usePathname, useRouter } from 'next/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '@/lib/auth/client';
import { renderWithQueryClient } from '@/test/render-with-query-client';
import RoleGuard from './RoleGuard';
import Dialog from '@/components/ui/Dialog';

vi.mock('next/navigation', () => ({ usePathname: vi.fn(), useRouter: vi.fn() }));
vi.mock('@/lib/auth/client', () => ({
  authApi: { getSession: vi.fn() },
}));
describe('RoleGuard', () => {
  const replace = vi.fn();

  beforeEach(() => {
    vi.mocked(usePathname).mockReturnValue('/teacher');
    vi.mocked(useRouter).mockReturnValue({ replace } as never);
    vi.mocked(authApi.getSession).mockReset();
    replace.mockReset();
  });

  it('renders protected content for the matching role', async () => {
    vi.mocked(authApi.getSession).mockResolvedValue({
      user: { id: 'teacher-1', login: 'teacher1', name: 'Анна', role: 'teacher' },
    });

    renderWithQueryClient(<RoleGuard requiredRole="teacher">content</RoleGuard>);

    expect(await screen.findByText('content')).toBeInTheDocument();
  });

  it('redirects to login when the session is absent', async () => {
    vi.mocked(authApi.getSession).mockResolvedValue(null);

    renderWithQueryClient(<RoleGuard requiredRole="teacher">content</RoleGuard>);

    expect(await screen.findByText('Переход ко входу…')).toBeInTheDocument();
    expect(replace).toHaveBeenCalledWith('/login');
  });

  it('renders forbidden state for another role', async () => {
    vi.mocked(authApi.getSession).mockResolvedValue({
      user: { id: 'student-1', login: 'student1', name: 'Иван', role: 'student' },
    });

    renderWithQueryClient(<RoleGuard requiredRole="teacher">content</RoleGuard>);

    expect(await screen.findByText('Раздел недоступен')).toBeInTheDocument();
    expect(screen.queryByText('content')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'В свой раздел' })).toHaveAttribute('href', '/');
  });

  it.each(['same', 'other', 'signed-out'])('protects the open page and portalled form during verification then restores only its owner (%s)', async (result) => {
    const first = { user: { id: 'teacher-1', login: 'teacher1', name: 'Анна', role: 'teacher' as const } };
    vi.mocked(usePathname).mockReturnValue('/teacher/students');
    const check = Promise.withResolvers<typeof first>();
    const next = result === 'signed-out' ? null : result === 'other' ? { user: { ...first.user, id: 'teacher-2' } } : first;
    vi.mocked(authApi.getSession).mockResolvedValueOnce(first).mockReturnValueOnce(check.promise).mockResolvedValue(next);
    function ProtectedForm() {
      const [open, setOpen] = useState(false);
      return <>
        <input aria-label="Список" />
        <button onClick={() => setOpen(true)}>Изменить</button>
        <Dialog open={open} onOpenChange={setOpen} title="Изменение данных" description="Доступ ограничен">
          <input aria-label="Имя" />
        </Dialog>
      </>;
    }
    renderWithQueryClient(<RoleGuard requiredRole="teacher"><ProtectedForm /></RoleGuard>);
    const list = await screen.findByLabelText('Список');
    fireEvent.change(list, { target: { value: 'Проверка' } });
    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
    const name = await screen.findByLabelText('Имя');
    fireEvent.change(name, { target: { value: 'Новое имя' } });
    fireEvent(window, new Event('visibilitychange'));
    await screen.findByText('Проверка доступа…');
    expect(list).not.toBeVisible();
    expect(name).not.toBeVisible();
    await act(async () => { check.reject(new Error('network')); });
    const retry = await screen.findByRole('button', { name: 'Повторить' });
    expect(list).not.toBeVisible();
    expect(name).not.toBeVisible();
    fireEvent.click(retry);
    if (result === 'same') {
      await waitFor(() => expect(name).toBeVisible());
      expect(name).toHaveValue('Новое имя');
      expect(list).toBeVisible();
      expect(list).toHaveValue('Проверка');
    } else {
      await waitFor(() => expect(list).not.toBeInTheDocument());
      expect(name).not.toBeInTheDocument();
      if (next) expect(await screen.findByLabelText('Список')).toHaveValue('');
      else expect(replace).toHaveBeenCalledWith('/login');
    }
  });

  it('does not present an API failure as a missing session', async () => {
    vi.mocked(authApi.getSession).mockRejectedValue(new Error('network'));

    renderWithQueryClient(<RoleGuard requiredRole="teacher">content</RoleGuard>);

    expect(await screen.findByText('Сервис временно недоступен')).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByText('content')).not.toBeInTheDocument();
    vi.mocked(authApi.getSession).mockResolvedValue({
      user: { id: 'teacher-1', login: 'teacher1', name: 'Анна', role: 'teacher' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('content')).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it('preserves the mounted teacher editor when the session expires, but not for another account', async () => {
    vi.mocked(usePathname).mockReturnValue('/teacher/works/00000000-0000-4000-8000-000000000001');
    const owner = { user: { id: 'teacher-1', login: 'teacher1', name: 'Анна', role: 'teacher' as const } };
    vi.mocked(authApi.getSession).mockResolvedValue(owner);
    function Draft() { const [value, setValue] = useState(''); return <input aria-label="Черновик" value={value} onChange={(event) => setValue(event.target.value)} />; }
    const { queryClient } = renderWithQueryClient(<RoleGuard requiredRole="teacher"><Draft /></RoleGuard>);
    fireEvent.change(await screen.findByLabelText('Черновик'), { target: { value: 'Несохранённый ввод' } });
    await act(async () => { queryClient.setQueryData(authQueryKeys.session(), null); });
    expect(screen.getByLabelText('Черновик')).toHaveValue('Несохранённый ввод');
    expect(replace).not.toHaveBeenCalled();
    await act(async () => { queryClient.setQueryData(authQueryKeys.session(), { user: { ...owner.user, id: 'teacher-2' } }); });
    await waitFor(() => expect(screen.getByLabelText('Черновик')).toHaveValue(''));
  });
});
