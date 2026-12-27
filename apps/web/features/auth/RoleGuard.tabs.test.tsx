import { useState } from 'react';
import { usePendingWork, useWriteAction } from '@/lib/api/write-owner';
import { apiRequest } from '@/lib/api/client';
import { useWriteBoundary } from './useWriteBoundary';
import { act, fireEvent, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { authApi } from '@/lib/auth/client';
import { studentLibraryQueryKeys } from '@/lib/query/keys';
import { renderWithQueryClient } from '@/test/render-with-query-client';
import RoleGuard from './RoleGuard';
import { useAuthSession } from './useAuthSession';

const client = vi.hoisted(() => ({
  signIn: { username: vi.fn() }, signOut: vi.fn(), getSession: vi.fn(),
}));
const location = vi.hoisted(() => ({ path: '/student' }));
const replace = vi.hoisted(() => vi.fn());
vi.mock('better-auth/react', () => ({ createAuthClient: () => client }));
vi.mock('better-auth/client/plugins', () => ({ usernameClient: () => ({}) }));
vi.mock('next/navigation', () => ({ usePathname: () => location.path, useRouter: () => ({ replace }) }));

const channels = new Set<TestChannel>();
const sent: unknown[] = [];
class TestChannel {
  onmessage: ((event: MessageEvent) => void) | null = null;
  constructor(readonly name: string) { channels.add(this); }
  postMessage(data: unknown) {
    sent.push(data);
    for (const channel of channels) {
      if (channel !== this && channel.name === this.name) channel.onmessage?.(new MessageEvent('message', { data }));
    }
  }
  close() { channels.delete(this); }
}

const firstUser = '123e4567-e89b-12d3-a456-426614174000';
const secondUser = '123e4567-e89b-12d3-a456-426614174001';
const result = (id: string) => ({ data: { user: { id, name: 'Ученик', username: 'login', role: 'student', isActive: true } } });
function Profile() {
  const session = useAuthSession();
  return <span>{session.data?.user.id}</span>;
}
function tab() {
  return renderWithQueryClient(<RoleGuard requiredRole="student"><Profile /></RoleGuard>);
}

beforeEach(() => {
  vi.resetAllMocks();
  location.path = '/student';
  vi.stubGlobal('BroadcastChannel', TestChannel);
  channels.clear();
  sent.length = 0;
  client.getSession.mockResolvedValue(result(firstUser));
  client.signIn.username.mockResolvedValue(result(secondUser));
  client.signOut.mockResolvedValue({ data: { success: true } });
});
afterEach(() => { vi.unstubAllGlobals(); });

it('uses server sessions for each tab, sends no identity and stops listening after unmount', async () => {
  const first = tab();
  const second = tab();
  await waitFor(() => expect(screen.getAllByText(firstUser)).toHaveLength(2));
  const key = studentLibraryQueryKeys.all();
  first.queryClient.setQueryData(key, 'old');
  second.queryClient.setQueryData(key, 'same');
  client.getSession.mockResolvedValueOnce(result(secondUser)).mockResolvedValueOnce(result(firstUser));
  await act(async () => { await authApi.signIn('login', 'synthetic'); });
  await screen.findByText(secondUser);
  expect(screen.getByText(firstUser)).toBeVisible();
  expect(first.queryClient.getQueryData(key)).toBeUndefined();
  expect(second.queryClient.getQueryData(key)).toBe('same');
  expect(sent).toEqual(['changed']);
  expect(client.getSession).toHaveBeenCalledTimes(4);
  second.unmount();
  client.getSession.mockResolvedValue({ data: null });
  await act(async () => { await authApi.signOut(firstUser); });
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
  expect(sent).toEqual(['changed', 'changed']);
  expect(client.getSession).toHaveBeenCalledTimes(5);
  first.unmount();
  expect(channels.size).toBe(0);
});

it('keeps the work out of view while verifying a change and after sign-out in a different tab', async () => {
  location.path = '/student/works/local';
  const pending = Promise.withResolvers<{ data: null }>();
  renderWithQueryClient(<RoleGuard requiredRole="student"><input aria-label="Ответ" defaultValue="Личное" /></RoleGuard>);
  const field = await screen.findByRole('textbox');
  client.getSession.mockReturnValueOnce(pending.promise);
  await act(async () => { await authApi.signOut(firstUser); });
  await waitFor(() => expect(client.getSession).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(field).not.toBeVisible());
  await act(async () => pending.resolve({ data: null }));
  await screen.findByText('В другой вкладке выполнен выход');
  expect(field).not.toBeVisible();
  expect(replace).not.toHaveBeenCalled();
  client.getSession.mockResolvedValue(result(firstUser));
  await act(async () => { await authApi.signIn('login', 'synthetic'); });
  await waitFor(() => expect(field).toBeVisible());
  expect(screen.getByRole('textbox')).toBe(field);
  expect(field).toHaveValue('Личное');
});

it('keeps the work hidden on a failed change check and remounts for another account', async () => {
  location.path = '/student/works/local';
  renderWithQueryClient(<RoleGuard requiredRole="student"><input aria-label="Ответ" /></RoleGuard>);
  const field = await screen.findByRole('textbox');
  client.getSession.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { await authApi.signIn('login', 'synthetic'); });
  const retry = await screen.findByRole('button', { name: 'Повторить' });
  expect(field).not.toBeVisible();
  client.getSession.mockResolvedValue(result(secondUser));
  await act(async () => retry.click());
  await waitFor(() => expect(field).not.toBeInTheDocument());
  expect(await screen.findByRole('textbox')).toBeVisible();
});

function Draft() {
  const [value, setValue] = useState('');
  const save = useWriteAction((owner, answer: string) => apiRequest('/save', { method: 'PUT', body: { answer }, owner }));
  usePendingWork(Boolean(value));
  return <>
    <input aria-label="Ответ" value={value} onChange={event => setValue(event.target.value)} />
    <button onClick={() => { void save(value).catch(() => undefined); }}>Сохранить</button>
  </>;
}

it.each(['response', 'notification'])('recovers a dirty editor after a different account, %s first', async order => {
  location.path = '/student/works/local';
  const pending = Promise.withResolvers<Response>();
  const request = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValueOnce(Response.json({}));
  vi.stubGlobal('fetch', request);
  renderWithQueryClient(<RoleGuard requiredRole="student"><Draft /></RoleGuard>);
  const field = await screen.findByRole('textbox');
  fireEvent.change(field, { target: { value: '42' } });
  fireEvent.click(screen.getByText('Сохранить'));
  expect(request.mock.calls[0][1].headers['x-continuum-user-id']).toBe(firstUser);
  client.getSession.mockResolvedValue(result(secondUser));
  const reject = () => pending.resolve(Response.json({ code: 'SESSION_USER_CHANGED' }, { status: 412 }));
  if (order === 'response') await act(async () => reject());
  await act(async () => { await authApi.signIn('login', 'synthetic'); });
  await screen.findByText('Аккаунт изменился');
  if (order === 'notification') await act(async () => reject());
  expect(field).not.toBeVisible();
  await act(async () => screen.getByText('Проверить вход').click());
  expect(field).not.toBeVisible();
  expect(request).toHaveBeenCalledOnce();
  client.getSession.mockResolvedValue(result(firstUser));
  await act(async () => screen.getByText('Проверить вход').click());
  await waitFor(() => expect(field).toBeVisible());
  expect(field).toHaveValue('42');
  fireEvent.click(screen.getByText('Сохранить'));
  expect(request.mock.calls[1]).toEqual(request.mock.calls[0]);
});

it('ignores late responses from the previous editor without unlocking the next one', () => {
  const { result: state } = renderHook(useWriteBoundary);
  act(() => state.current.setOwner({ id: firstUser, workPath: '/work' }));
  const previous = state.current.writer!;
  act(() => state.current.setOwner({ id: secondUser, workPath: '/work' }));
  act(() => previous.onMismatch());
  expect(state.current.rejected).toBe(false);
  act(() => state.current.writer!.onMismatch());
  act(() => { previous.onMismatch(); previous.resume(); });
  expect(state.current.rejected).toBe(true);
  expect(state.current.writer!.userId).toBe(secondUser);
  act(() => state.current.writer!.resume());
  expect(state.current.rejected).toBe(false);
});

it('ignores a late session response from before the notification', async () => {
  const pending = Promise.withResolvers<ReturnType<typeof result>>();
  client.getSession.mockReturnValueOnce(pending.promise).mockResolvedValue(result(secondUser));
  tab();
  await waitFor(() => expect(client.getSession).toHaveBeenCalledOnce());
  await act(async () => { await authApi.signIn('login', 'synthetic'); });
  await screen.findByText(secondUser);
  await act(async () => { pending.resolve(result(firstUser)); });
  expect(screen.queryByText(firstUser)).not.toBeInTheDocument();
  expect(client.getSession).toHaveBeenCalledTimes(2);
});

it('does not rebroadcast a failed session check or retry it in a loop', async () => {
  tab();
  await screen.findByText(firstUser);
  client.getSession.mockRejectedValue(new Error('offline'));
  await act(async () => { await authApi.signOut(firstUser); });
  await screen.findByText('Сервис временно недоступен');
  expect(sent).toEqual(['changed']);
  expect(client.getSession).toHaveBeenCalledTimes(2);
  expect(replace).not.toHaveBeenCalled();
});

it('does not announce denied login or lost logout responses as confirmed changes', async () => {
  tab();
  await screen.findByText(firstUser);
  client.signIn.username.mockResolvedValueOnce({ error: { status: 401 } });
  client.signOut.mockRejectedValueOnce(new Error('offline'));
  await expect(authApi.signIn('login', 'synthetic')).rejects.toMatchObject({ status: 401 });
  await expect(authApi.signOut(firstUser)).rejects.toThrow('offline');
  expect(sent).toEqual([]);
  expect(client.getSession).toHaveBeenCalledOnce();
});

it.each([
  undefined,
  class { constructor() { throw new Error('denied'); } },
  class extends TestChannel { postMessage() { throw new Error('unavailable'); } },
])('keeps local authentication working without a usable channel', async (channel) => {
  vi.stubGlobal('BroadcastChannel', channel);
  tab();
  await screen.findByText(firstUser);
  expect((await authApi.signIn('login', 'synthetic')).user.id).toBe(secondUser);
  expect(await authApi.signOut(firstUser)).toEqual({ success: true });
  expect(sent).toEqual([]);
});
