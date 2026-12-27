import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { isCancelledError, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { authApi } from '@/lib/auth/client';
import { authQueryKeys } from '@/lib/query/keys';
import StudentReauthenticate from './StudentReauthenticate';

vi.mock('@/lib/auth/client', () => ({ authApi: { signIn: vi.fn(), signOut: vi.fn() } }));
it('ignores a login response after leaving the old account and does not resume its work', async () => {
  const cache = new QueryClient();
  const ready = vi.fn();
  const pending = Promise.withResolvers<Awaited<ReturnType<typeof authApi.signIn>>>();
  vi.mocked(authApi.signIn).mockReturnValueOnce(pending.promise);
  const dialog = render(<QueryClientProvider client={cache}><StudentReauthenticate owner="owner" login="first" onReady={ready} /></QueryClientProvider>);
  fireEvent.change(screen.getByLabelText('Пароль для продолжения работы'), { target: { value: 'test' } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти и продолжить' }));
  dialog.unmount();
  const current = { user: { id: 'next', role: 'student' } };
  cache.setQueryData(authQueryKeys.session(), current);
  await act(async () => {
    pending.resolve({ user: { id: 'owner', role: 'student', login: 'first', name: 'Ученик' } });
    await pending.promise;
  });
  expect(ready).not.toHaveBeenCalled();
  expect(cache.getQueryData(authQueryKeys.session())).toEqual(current);
});
it('keeps the restored student session when an older session check returns null', async () => {
  const cache = new QueryClient();
  const ready = vi.fn();
  const restored = { user: { id: 'owner', role: 'student', login: 'first', name: 'Ученик' } } as const;
  vi.mocked(authApi.signIn).mockResolvedValueOnce(restored);
  cache.setQueryData(authQueryKeys.session(), null);
  const previous = Promise.withResolvers<null>();
  const check = cache.fetchQuery({ queryKey: authQueryKeys.session(), queryFn: () => previous.promise })
    .catch(error => { if (!isCancelledError(error)) throw error; });
  render(<QueryClientProvider client={cache}><StudentReauthenticate owner="owner" login="first" onReady={ready} /></QueryClientProvider>);
  fireEvent.change(screen.getByLabelText('Пароль для продолжения работы'), { target: { value: 'test' } });
  fireEvent.click(screen.getByRole('button', { name: 'Войти и продолжить' }));
  await waitFor(() => expect(ready).toHaveBeenCalledOnce());
  await act(async () => { previous.resolve(null); await check; });
  expect(cache.getQueryData(authQueryKeys.session())).toEqual(restored);
});

it('keeps the work on failed login and refuses to resume under another account', async () => {
  const ready = vi.fn();
  vi.mocked(authApi.signIn).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ user: { id: 'other', role: 'student' } } as never).mockResolvedValueOnce({ user: { id: 'owner', role: 'student' } } as never);
  render(<QueryClientProvider client={new QueryClient()}><StudentReauthenticate owner="owner" login="student1" onReady={ready} /></QueryClientProvider>);
  await waitFor(() => expect(screen.getByLabelText('Пароль для продолжения работы')).toHaveFocus());
  const submit = () => { fireEvent.change(screen.getByLabelText('Пароль для продолжения работы'), { target: { value: 'password' } }); fireEvent.click(screen.getByRole('button', { name: 'Войти и продолжить' })); };
  submit();
  await screen.findByRole('alert');
  expect(ready).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Пароль для продолжения работы')).toHaveValue('');
  submit();
  await waitFor(() => expect(authApi.signOut).toHaveBeenCalledOnce());
  expect(ready).not.toHaveBeenCalled();
  submit();
  await waitFor(() => expect(ready).toHaveBeenCalledOnce());
});
