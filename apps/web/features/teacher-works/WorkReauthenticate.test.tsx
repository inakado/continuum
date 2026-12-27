import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { isCancelledError, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { authApi } from '@/lib/auth/client';
import { authQueryKeys } from '@/lib/query/keys';
import WorkReauthenticate from './WorkReauthenticate';

vi.mock('@/lib/auth/client', () => ({ authApi: { signIn: vi.fn(), signOut: vi.fn().mockResolvedValue(undefined) } }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const teacher = (id: string) => ({ user: { id, role: 'teacher' as const, login: id, name: 'Преподаватель' } });
function pendingLogin() {
  const client = new QueryClient();
  client.setQueryData(authQueryKeys.session(), null);
  const ready = vi.fn();
  const login = Promise.withResolvers<ReturnType<typeof teacher>>();
  vi.mocked(authApi.signIn).mockReturnValueOnce(login.promise);
  const { unmount } = render(<QueryClientProvider client={client}>
    <WorkReauthenticate owner="owner" login="owner" onReady={ready} onClose={vi.fn()} />
  </QueryClientProvider>);
  fireEvent.change(screen.getByLabelText('Пароль для сохранения работы'), { target: { value: 'test' } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти и сохранить' }));
  expect(authApi.signIn).toHaveBeenCalledOnce();
  return { client, ready, login, unmount };
}

it.each(['owner', 'someone-else'])('ignores a late response for %s after leaving the editor', async (id) => {
  const { client, ready, login, unmount } = pendingLogin();
  unmount();
  await act(async () => { login.resolve(teacher(id)); });
  expect(client.getQueryData(authQueryKeys.session())).toBeNull();
  expect(ready).not.toHaveBeenCalled();
  expect(authApi.signOut).not.toHaveBeenCalled();
});

it('does not replace another teacher while the previous dialog is still mounted', async () => {
  const { client, ready, login } = pendingLogin();
  client.setQueryData(authQueryKeys.session(), teacher('next'));
  await act(async () => { login.resolve(teacher('owner')); });
  expect(client.getQueryData(authQueryKeys.session())).toEqual(teacher('next'));
  expect(ready).not.toHaveBeenCalled();
  expect(authApi.signOut).not.toHaveBeenCalled();
});

it('does not repopulate a cleared session with a late login', async () => {
  const { client, ready, login } = pendingLogin();
  client.clear();
  await act(async () => { login.resolve(teacher('owner')); });
  expect(client.getQueryData(authQueryKeys.session())).toBeUndefined();
  expect(ready).not.toHaveBeenCalled();
});

it('resumes the original teacher after expiry', async () => {
  const { client, ready, login } = pendingLogin();
  await act(async () => { login.resolve(teacher('owner')); });
  expect(client.getQueryData(authQueryKeys.session())).toEqual(teacher('owner'));
  expect(ready).toHaveBeenCalledOnce();
});

it('does not let an older session check undo a confirmed reauthentication', async () => {
  const { client, ready, login } = pendingLogin();
  const previous = Promise.withResolvers<null>();
  const check = client.fetchQuery({ queryKey: authQueryKeys.session(), queryFn: () => previous.promise })
    .catch(error => { if (!isCancelledError(error)) throw error; });
  await act(async () => { login.resolve(teacher('owner')); });
  expect(ready).toHaveBeenCalledOnce();
  await act(async () => { previous.resolve(null); await check; });
  expect(client.getQueryData(authQueryKeys.session())).toEqual(teacher('owner'));
});

it('preserves the editor on failed login, rejects another account and restores only the original teacher', async () => {
  const ready = vi.fn(), close = vi.fn(), client = new QueryClient();
  client.setQueryData(authQueryKeys.session(), null);
  vi.mocked(authApi.signIn).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ user: { id: 'other', role: 'teacher' } } as never).mockResolvedValueOnce({ user: { id: 'owner', role: 'student' } } as never).mockResolvedValueOnce({ user: { id: 'owner', role: 'teacher' } } as never);
  render(<QueryClientProvider client={client}><WorkReauthenticate owner="owner" login="teacher1" onReady={ready} onClose={close} /></QueryClientProvider>);
  const submit = () => { fireEvent.change(screen.getByLabelText('Пароль для сохранения работы'), { target: { value: 'password' } }); fireEvent.click(screen.getByRole('button', { name: 'Войти и сохранить' })); };
  submit(); await screen.findByRole('alert');
  expect(ready).not.toHaveBeenCalled(); expect(screen.getByLabelText('Пароль для сохранения работы')).toHaveValue('');
  submit(); await waitFor(() => expect(authApi.signOut).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Отмена' })).toBeEnabled());
  submit(); await waitFor(() => expect(authApi.signOut).toHaveBeenCalledTimes(2));
  expect(ready).not.toHaveBeenCalled(); expect(client.getQueryData(authQueryKeys.session())).toBeNull();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Отмена' })).toBeEnabled());
  submit(); await waitFor(() => expect(ready).toHaveBeenCalledOnce());
  expect(client.getQueryData(authQueryKeys.session())).toEqual({ user: { id: 'owner', role: 'teacher' } });
});
