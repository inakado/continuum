import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import type { AssessmentWorkDetail } from '@continuum/shared';
import { SessionHidden } from '@/components/ui/SessionPortal';
import { useWorkDraft } from './use-work-draft';
import { teacherWorksApi } from './teacher-works.api';
import { ApiError } from '@/lib/api/client';
import { authQueryKeys, teacherWorkQueryKeys } from '@/lib/query/keys';

vi.mock('./teacher-works.api', () => ({ teacherWorksApi: { update: vi.fn() } }));
const initial: AssessmentWorkDetail = { id: '00000000-0000-4000-8000-000000000001', title: 'МКТ', instructions: '', gradeBand: 'grade_10_11', revision: 1, taskCount: 0, maxPoints: 0, updatedAt: '2026-10-17T00:00:00Z', items: [] };
const added: AssessmentWorkDetail['items'][number] = {
  id: '00000000-0000-4000-8000-000000000002', version: 1, statement: 'Условие', solution: null, images: {},
  task: { id: 'task', title: 'Давление', type: 'extended', gradeBand: 'grade_10_11', topicPath: ['МКТ'], maxPoints: 2, source: { provider: 'Авторское' } },
};
const owner = { user: { id: 'first', role: 'teacher' } };
const sessionKey = authQueryKeys.session();
const detailKey = teacherWorkQueryKeys.detail(initial.id);
function ownedDraft(cache = new QueryClient()) {
  cache.setQueryData(sessionKey, owner);
  const hook = renderHook(() => useWorkDraft(initial), {
    wrapper: ({ children }) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>,
  });
  return { ...hook, cache };
}

it('flushes immediately and drains edits made during one shared in-flight save', async () => {
  vi.mocked(teacherWorksApi.update).mockReset();
  let finish!: (work: AssessmentWorkDetail) => void;
  vi.mocked(teacherWorksApi.update).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; })).mockResolvedValueOnce({ ...initial, title: 'Вторая', revision: 3 });
  const { result, unmount } = ownedDraft();
  act(() => result.current.change({ title: 'Первая' }));
  let flush!: Promise<boolean>;
  act(() => { flush = result.current.flush(); expect(result.current.flush()).toBe(flush); });
  await waitFor(() => expect(teacherWorksApi.update).toHaveBeenCalledOnce());
  act(() => result.current.change({ title: 'Вторая' }));
  await act(async () => { finish({ ...initial, title: 'Первая', revision: 2 }); expect(await flush).toBe(true); });
  expect(teacherWorksApi.update).toHaveBeenCalledTimes(2);
  expect(vi.mocked(teacherWorksApi.update).mock.calls[1][2]).toMatchObject({ title: 'Вторая', expectedRevision: 2 });
  expect(result.current.dirty).toBe(false);
  unmount();
});

it('does not retry a revision conflict and stops later saves after explicit discard', async () => {
  vi.mocked(teacherWorksApi.update).mockReset().mockRejectedValue(new ApiError(409, 'Работа изменилась'));
  const { result, unmount } = ownedDraft();
  act(() => result.current.change({ title: 'Моя редакция' }));
  await act(async () => { expect(await result.current.flush()).toBe(false); });
  await act(async () => { expect(await result.current.flush()).toBe(false); });
  expect(teacherWorksApi.update).toHaveBeenCalledOnce();
  act(() => result.current.discard());
  await act(async () => { expect(await result.current.flush()).toBe(true); });
  expect(teacherWorksApi.update).toHaveBeenCalledOnce();
  unmount();
});

it('sends the corrected draft with a fresh request id after a deleted bank task caused a 400', async () => {
  const update = vi.mocked(teacherWorksApi.update).mockReset();
  update.mockRejectedValueOnce(new ApiError(400, 'Задание удалено из банка.')).mockResolvedValueOnce({ ...initial, title: 'Новая тема', revision: 2 });
  const { result, unmount } = ownedDraft();
  act(() => result.current.change({ items: [added] }));
  await act(async () => { expect(await result.current.flush()).toBe(false); });
  expect(result.current.error).toBeInstanceOf(ApiError);
  act(() => result.current.change({ items: [], title: 'Новая тема' }));
  await act(async () => { expect(await result.current.flush()).toBe(true); });
  expect(update).toHaveBeenCalledTimes(2);
  const [first, second] = update.mock.calls.map(call => call[2]);
  expect(first.items).toEqual([{ taskId: added.id, version: added.version }]);
  expect(second).toMatchObject({ items: [], title: 'Новая тема', expectedRevision: 1 });
  expect(second.requestId).not.toBe(first.requestId);
  expect(result.current.dirty).toBe(false);
  unmount();
});

it('clears a 400 without replaying the rejected edits when the saved draft is restored', async () => {
  const update = vi.mocked(teacherWorksApi.update).mockReset().mockRejectedValue(new ApiError(400, 'Задание удалено из банка.'));
  const { result, unmount } = ownedDraft();
  act(() => result.current.change({ items: [added] }));
  await act(async () => { expect(await result.current.flush()).toBe(false); });
  act(() => result.current.change({ items: [] }));
  expect(result.current.error).toBeNull();
  expect(result.current.dirty).toBe(false);
  await act(async () => { expect(await result.current.flush()).toBe(true); });
  expect(update).toHaveBeenCalledOnce();
  unmount();
});

it.each([true, false])('resolves a reverted draft after a late 400 only for its original teacher (same owner: %s)', async (sameOwner) => {
  let reject!: (reason: Error) => void;
  const update = vi.mocked(teacherWorksApi.update).mockReset().mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
  const { result, unmount, cache } = ownedDraft();
  act(() => result.current.change({ items: [added] }));
  let flushing!: Promise<boolean>;
  act(() => { flushing = result.current.flush(); });
  await waitFor(() => expect(update).toHaveBeenCalledOnce());
  act(() => result.current.change({ items: [] }));
  if (!sameOwner) cache.setQueryData(sessionKey, { user: { id: 'next', role: 'teacher' } });
  await act(async () => {
    reject(new ApiError(400, 'Задание удалено из банка.'));
    expect(await flushing).toBe(sameOwner);
  });
  expect(result.current.error).toBeNull();
  expect(result.current.dirty).toBe(false);
  expect(update).toHaveBeenCalledOnce();
  unmount();
});

it('retries an uncertain save with the same request, then saves newer edits at the acknowledged revision', async () => {
  const update = vi.mocked(teacherWorksApi.update);
  update.mockReset();
  update.mockRejectedValueOnce(new Error('Сеть недоступна')).mockResolvedValueOnce({ ...initial, title: 'Первая', revision: 2 }).mockResolvedValueOnce({ ...initial, title: 'Вторая', revision: 3 });
  const { result, unmount } = ownedDraft();
  act(() => result.current.change({ title: 'Первая' }));
  await waitFor(() => expect(result.current.error).not.toBeNull());
  const firstRequest = update.mock.calls[0][2];
  act(() => result.current.change({ title: 'Вторая' }));
  act(() => result.current.retry());
  await waitFor(() => expect(update).toHaveBeenCalledTimes(3), { timeout: 3000 });
  expect(update.mock.calls[1][2]).toEqual(firstRequest);
  expect(update.mock.calls[2][2]).toMatchObject({ title: 'Вторая', expectedRevision: 2 });
  await waitFor(() => expect(result.current.dirty).toBe(false));
  unmount();
});

it('does not send newer edits or update cached data after discarding an in-flight save', async () => {
  let finish!: (work: AssessmentWorkDetail) => void;
  vi.mocked(teacherWorksApi.update).mockReset().mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  const { result, unmount, cache } = ownedDraft();
  act(() => result.current.change({ title: 'Отправленное' }));
  let flush!: Promise<boolean>;
  act(() => { flush = result.current.flush(); });
  await waitFor(() => expect(teacherWorksApi.update).toHaveBeenCalledOnce());
  act(() => { result.current.change({ title: 'Не отправлять' }); result.current.discard(); });
  await act(async () => { finish({ ...initial, revision: 2 }); expect(await flush).toBe(false); });
  expect(teacherWorksApi.update).toHaveBeenCalledOnce();
  expect(cache.getQueryCache().findAll().map(query => query.queryKey)).toEqual([sessionKey]);
  unmount();
});

it('never sends a draft without an authenticated owner at mount', async () => {
  const update = vi.mocked(teacherWorksApi.update).mockReset().mockResolvedValue({ ...initial, revision: 2 });
  const cache = new QueryClient();
  const { result, unmount } = renderHook(() => useWorkDraft(initial), {
    wrapper: ({ children }) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>,
  });
  act(() => result.current.change({ title: 'Мой ввод' }));
  await act(async () => { expect(await result.current.flush()).toBe(false); });
  cache.setQueryData(sessionKey, owner);
  await act(async () => { expect(await result.current.flush()).toBe(false); });
  expect(update).not.toHaveBeenCalled();
  unmount();
});

it.each(['another teacher', 'role change', 'cleared cache', 'unmount'])('ignores a late save and stops queued edits after %s', async (change) => {
  const pending = Promise.withResolvers<AssessmentWorkDetail>();
  const update = vi.mocked(teacherWorksApi.update).mockReset()
    .mockReturnValueOnce(pending.promise).mockResolvedValue({ ...initial, title: 'Вторая', revision: 3 });
  const { cache, result, unmount } = ownedDraft();
  act(() => result.current.change({ title: 'Первая' }));
  let flush!: Promise<boolean>;
  act(() => { flush = result.current.flush(); });
  await waitFor(() => expect(update).toHaveBeenCalledOnce());
  act(() => result.current.change({ title: 'Вторая' }));
  if (change === 'unmount') unmount();
  else if (change === 'cleared cache') cache.clear();
  else if (change === 'role change') cache.setQueryData(sessionKey, { user: { id: 'first', role: 'student' } });
  else cache.setQueryData(sessionKey, { user: { id: 'other', role: 'teacher' } });
  await act(async () => {
    pending.resolve({ ...initial, title: 'Первая', revision: 2 });
    expect(await flush).toBe(false);
  });
  expect(update).toHaveBeenCalledOnce();
  expect(cache.getQueryData(detailKey)).toBeUndefined();
  unmount();
});

it('does not begin a queued save after a switch to a different teacher', async () => {
  const update = vi.mocked(teacherWorksApi.update).mockReset().mockResolvedValue({ ...initial, revision: 2 });
  const { cache, result, unmount } = ownedDraft();
  act(() => result.current.change({ title: 'Мой ввод' }));
  await act(async () => {
    const pending = result.current.flush();
    cache.setQueryData(sessionKey, { user: { id: 'next', role: 'teacher' } });
    expect(await pending).toBe(false);
  });
  expect(update).not.toHaveBeenCalled();
  unmount();
});

it('holds autosave across a pending session change and resumes for its verified owner', async () => {
  const cache = new QueryClient();
  cache.setQueryData(sessionKey, owner);
  vi.mocked(teacherWorksApi.update).mockReset().mockResolvedValue({ ...initial, revision: 2, title: 'Новая' });
  let locked = false;
  const { result, rerender, unmount } = renderHook(() => useWorkDraft(initial), {
    wrapper: ({ children }) => <QueryClientProvider client={cache}><SessionHidden value={locked}>{children}</SessionHidden></QueryClientProvider>,
  });
  act(() => result.current.change({ title: 'Новая' }));
  await act(async () => cache.invalidateQueries({ queryKey: sessionKey, refetchType: 'none' }));
  locked = true;
  rerender();
  await act(async () => expect(await result.current.flush()).toBe(false));
  expect(teacherWorksApi.update).not.toHaveBeenCalled();
  act(() => cache.setQueryData(sessionKey, owner));
  locked = false;
  rerender();
  await waitFor(() => expect(result.current.dirty).toBe(false));
  expect(teacherWorksApi.update).toHaveBeenCalledOnce();
  unmount();
});

it('does not treat an interrupted success as a rejected login when the same teacher returns', async () => {
  const cache = new QueryClient();
  cache.setQueryData(sessionKey, owner);
  const accepted = { ...initial, title: 'Моя версия', revision: 2 };
  const response = Promise.withResolvers<AssessmentWorkDetail>();
  const update = vi.mocked(teacherWorksApi.update).mockReset().mockReturnValueOnce(response.promise).mockResolvedValue(accepted);
  let locked = false;
  const { result, rerender, unmount } = renderHook(() => useWorkDraft(initial), {
    wrapper: ({ children }) => <QueryClientProvider client={cache}><SessionHidden value={locked}>{children}</SessionHidden></QueryClientProvider>,
  });
  act(() => result.current.change({ title: accepted.title }));
  await waitFor(() => expect(update).toHaveBeenCalledOnce());
  locked = true;
  rerender();
  await act(async () => response.resolve(accepted));
  expect(cache.getQueryData(detailKey)).toBeUndefined();
  locked = false;
  rerender();
  await waitFor(() => expect(result.current.dirty).toBe(false));
  expect(update.mock.calls[1]).toEqual(update.mock.calls[0]);
  expect(result.current.error).toBeNull();
  unmount();
});

it('protects a reverted edit when its first success arrives during verification', async () => {
  const cache = new QueryClient();
  cache.setQueryData(sessionKey, owner);
  const accepted = { ...initial, title: 'Временная правка', revision: 2 };
  const response = Promise.withResolvers<AssessmentWorkDetail>();
  const update = vi.mocked(teacherWorksApi.update).mockReset().mockReturnValueOnce(response.promise)
    .mockResolvedValueOnce(accepted).mockResolvedValueOnce({ ...initial, revision: 3 });
  let hidden = false;
  const { result, rerender, unmount } = renderHook(() => useWorkDraft(initial), {
    wrapper: ({ children }) => <QueryClientProvider client={cache}><SessionHidden value={hidden}>{children}</SessionHidden></QueryClientProvider>,
  });
  act(() => result.current.change({ title: accepted.title }));
  let run!: Promise<boolean>;
  act(() => { run = result.current.flush(); });
  await waitFor(() => expect(update).toHaveBeenCalledOnce());
  act(() => result.current.change({ title: initial.title }));
  hidden = true;
  rerender();
  await act(async () => { response.resolve(accepted); expect(await run).toBe(false); });
  expect(result.current.dirty).toBe(true);
  hidden = false;
  rerender();
  await waitFor(() => expect(update).toHaveBeenCalledTimes(3));
  expect(update.mock.calls[1]).toEqual(update.mock.calls[0]);
  expect(update.mock.calls[2][2]).toMatchObject({ title: initial.title, expectedRevision: 2 });
  expect(result.current.dirty).toBe(false);
  expect(result.current.revision).toBe(3);
  unmount();
});

it('checks ownership again when the mutation actually starts', async () => {
  const update = vi.mocked(teacherWorksApi.update).mockReset();
  const gate = Promise.withResolvers<void>();
  const onMutate = vi.fn(() => gate.promise);
  const { cache, result, unmount } = ownedDraft(new QueryClient({ defaultOptions: { mutations: { onMutate } } }));
  act(() => result.current.change({ title: 'Мой ввод' }));
  let flush!: Promise<boolean>;
  act(() => { flush = result.current.flush(); });
  await waitFor(() => expect(onMutate).toHaveBeenCalledOnce());
  cache.setQueryData(sessionKey, { user: { id: 'next', role: 'teacher' } });
  await act(async () => { gate.resolve(); expect(await flush).toBe(false); });
  expect(update).not.toHaveBeenCalled();
  unmount();
});

it.each(['acknowledged', 'rejected with 400'])('handles a save %s while the owner session is expired', async (outcome) => {
  const pending = Promise.withResolvers<AssessmentWorkDetail>();
  const update = vi.mocked(teacherWorksApi.update).mockReset().mockReturnValueOnce(pending.promise)
    .mockImplementation(async (_owner, _id, body) => ({ ...initial, title: body.title, revision: body.expectedRevision + 1 }));
  const { cache, result, unmount } = ownedDraft();
  act(() => result.current.change({ title: 'Первая' }));
  let flush!: Promise<boolean>;
  act(() => { flush = result.current.flush(); });
  await waitFor(() => expect(update).toHaveBeenCalledOnce());
  cache.setQueryData(sessionKey, null);
  act(() => result.current.change({ title: 'Вторая' }));
  await act(async () => {
    if (outcome === 'acknowledged') pending.resolve({ ...initial, title: 'Первая', revision: 2 });
    else pending.reject(new ApiError(400, 'Задание больше недоступно.'));
    expect(await flush).toBe(false);
  });
  expect(update).toHaveBeenCalledOnce();
  expect(cache.getQueryData(detailKey)).toBeUndefined();
  expect(result.current.draft.title).toBe('Вторая');
  cache.setQueryData(sessionKey, owner);
  await act(async () => { expect(await result.current.flush()).toBe(true); });
  const bodies = update.mock.calls.map(call => call[2]);
  if (outcome === 'acknowledged') {
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toMatchObject({ title: 'Вторая', expectedRevision: 2 });
  } else {
    expect(bodies).toHaveLength(2);
    expect(bodies[1].requestId).not.toBe(bodies[0].requestId);
    expect(bodies[1]).toMatchObject({ title: 'Вторая', expectedRevision: 1 });
  }
  unmount();
});

it('retains an uncertain request while signed out and resumes it only for its owner', async () => {
  const update = vi.mocked(teacherWorksApi.update).mockReset()
    .mockRejectedValueOnce(new Error('Нет сети')).mockResolvedValueOnce({ ...initial, title: 'Первая', revision: 2 })
    .mockResolvedValueOnce({ ...initial, title: 'Вторая', revision: 3 });
  const { cache, result, unmount } = ownedDraft();
  act(() => result.current.change({ title: 'Первая' }));
  await act(async () => { expect(await result.current.flush()).toBe(false); });
  cache.setQueryData(sessionKey, null);
  act(() => result.current.change({ title: 'Вторая' }));
  await act(async () => { expect(await result.current.flush()).toBe(false); });
  expect(update).toHaveBeenCalledOnce();
  expect(result.current.draft.title).toBe('Вторая');
  cache.setQueryData(sessionKey, owner);
  await act(async () => { expect(await result.current.flush()).toBe(true); });
  expect(update.mock.calls[1][2]).toEqual(update.mock.calls[0][2]);
  expect(update.mock.calls[2][2]).toMatchObject({ title: 'Вторая', expectedRevision: 2 });
  expect(result.current.dirty).toBe(false);
  unmount();
});
