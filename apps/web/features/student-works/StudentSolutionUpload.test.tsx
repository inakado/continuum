import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import type { SolutionAnswer } from '@continuum/shared';
import { solutionsApi } from '@/lib/assessment/solutions.api';
import { authQueryKeys, solutionQueryKeys } from '@/lib/query/keys';
import StudentSolutionUpload from './StudentSolutionUpload';
import { useSolutionPhotos } from './use-solution-photos';
import StudentPhotoFeedback from './StudentPhotoFeedback';

vi.mock('@/lib/assessment/solutions.api', () => ({ solutionsApi: { list: vi.fn(), upload: vi.fn(), remove: vi.fn() } }));
const id = '00000000-0000-4000-8000-000000000001';
const empty: SolutionAnswer = { taskId: id, title: 'Газ', maxPoints: 2, revision: 0, locked: false, photos: [] };
const added: SolutionAnswer = { ...empty, revision: 1, photos: [{ id, contentType: 'image/png', sizeBytes: 3, url: '/assessment-solutions/photo', createdAt: '2026-10-18T00:00:00Z' }] };
function Harness({ onLeave }: { onLeave?: (saved: boolean) => void }) {
  const controller = useSolutionPhotos(id, true);
  return <><StudentSolutionUpload taskId={id} controller={controller} disabled={false} />
    {onLeave && <button onClick={() => void controller.flush().then(onLeave)}>К работам</button>}
    {controller.error && <button onClick={() => void controller.flush()}>Повторить</button>}<StudentPhotoFeedback photos={controller} />
  </>;
}
function show(answer = empty, onLeave?: (saved: boolean) => void) {
  vi.mocked(solutionsApi.list).mockResolvedValue([answer]);
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Harness onLeave={onLeave} /></QueryClientProvider>);
}
async function openPhotoMenu() {
  const button = await screen.findByRole('button', { name: 'Действия с фото 1' });
  fireEvent.keyDown(button, { key: 'ArrowDown' });
  return screen.findByRole('menu');
}
afterEach(() => { cleanup(); vi.resetAllMocks(); });
function photoQueue(answer: SolutionAnswer) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const key = solutionQueryKeys.studentAnswers(id);
  client.setQueryData(authQueryKeys.session(), { user: { id: 'first', role: 'student' } });
  vi.mocked(solutionsApi.list).mockResolvedValue([answer]);
  const hook = renderHook(() => useSolutionPhotos(id, true), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  return { ...hook, client, key };
}

it.each(['upload', 'late list', 'remove'])('reads the new presentation after a pending photo operation (%s)', async (kind) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(authQueryKeys.session(), { user: { id: 'first', role: 'student' } });
  const previous = kind === 'remove' ? added : empty;
  const saved = kind === 'remove' ? { ...empty, revision: 2 } : added;
  const late = Promise.withResolvers<SolutionAnswer[]>();
  const operation = Promise.withResolvers<SolutionAnswer[]>();
  vi.mocked(solutionsApi.list).mockResolvedValueOnce([previous])
    .mockReturnValueOnce(kind === 'late list' ? late.promise : Promise.resolve([previous]))
    .mockResolvedValue([{ ...saved, title: 'Новое условие' }]);
  vi.mocked(solutionsApi.upload).mockReturnValueOnce(operation.promise);
  vi.mocked(solutionsApi.remove).mockReturnValueOnce(operation.promise);
  const { result, rerender } = renderHook((version: string) => useSolutionPhotos(id, true, version), {
    initialProps: 'first',
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  await waitFor(() => expect(result.current.ready).toBe(true));
  act(() => {
    if (kind === 'remove') void result.current.remove(id, id);
    else result.current.add(id, [new File(['one'], 'one.png')]);
  });
  const pending = result.current.flush();
  const write = kind === 'remove' ? solutionsApi.remove : solutionsApi.upload;
  await waitFor(() => expect(write).toHaveBeenCalledOnce());
  rerender('second');
  await waitFor(() => expect(solutionsApi.list).toHaveBeenCalledTimes(2));
  if (kind !== 'late list') await waitFor(() => expect(result.current.ready).toBe(true));
  await act(async () => { operation.resolve([saved]); await pending; });
  await act(async () => { late.resolve([previous]); });
  await waitFor(() => expect(result.current.answers).toEqual([{ ...saved, title: 'Новое условие' }]));
  expect(write).toHaveBeenCalledOnce();
  expect(result.current.pending).toBe(false);
});

it.each(['leave', 'change user'])('ignores late uploads and stops the queue after %s', async (reason) => {
  const first = Promise.withResolvers<SolutionAnswer[]>();
  vi.mocked(solutionsApi.upload).mockReturnValueOnce(first.promise).mockResolvedValue([added]);
  const { client, key, result, unmount } = photoQueue(empty);
  await waitFor(() => expect(result.current.ready).toBe(true));
  act(() => result.current.add(id, [new File(['1'], '1.png'), new File(['2'], '2.png')]));
  const pending = result.current.flush();
  await waitFor(() => expect(solutionsApi.upload).toHaveBeenCalledOnce());
  if (reason === 'leave') {
    unmount();
    client.clear();
  } else {
    client.setQueryData(authQueryKeys.session(), { user: { id: 'second', role: 'student' } });
  }
  await act(async () => { first.resolve([added]); await pending; });
  expect(solutionsApi.upload).toHaveBeenCalledOnce();
  expect(client.getQueryData(key)).toEqual(reason === 'leave' ? undefined : [empty]);
});

it.each(['success', 'failure'])('ignores late DELETE %s after leaving the work', async (outcome) => {
  const response = Promise.withResolvers<SolutionAnswer[]>();
  vi.mocked(solutionsApi.remove).mockReturnValue(response.promise);
  const { client, key, result, unmount } = photoQueue(added);
  await waitFor(() => expect(result.current.ready).toBe(true));
  act(() => { void result.current.remove(id, id); });
  const pending = result.current.flush();
  await waitFor(() => expect(solutionsApi.remove).toHaveBeenCalledOnce());
  unmount();
  client.clear();
  if (outcome === 'success') response.resolve([empty]); else response.reject(new TypeError('offline'));
  await pending;
  expect(solutionsApi.list).toHaveBeenCalledOnce();
  expect(client.getQueryData(key)).toBeUndefined();
});

it('does not restart an unconfirmed upload when a manual refresh finishes after unmount', async () => {
  vi.mocked(solutionsApi.upload).mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue([added]);
  const { client, key, result, unmount } = photoQueue(empty);
  await waitFor(() => expect(result.current.ready).toBe(true));
  act(() => result.current.add(id, [new File(['1'], '1.png')]));
  await waitFor(() => expect(result.current.error).toBeTruthy());
  const refresh = Promise.withResolvers<SolutionAnswer[]>();
  vi.mocked(solutionsApi.list).mockReturnValueOnce(refresh.promise);
  const retry = result.current.retry();
  await waitFor(() => expect(solutionsApi.list).toHaveBeenCalledTimes(2));
  unmount();
  client.setQueryData(key, [added]);
  refresh.resolve([empty]);
  await retry;
  expect(solutionsApi.upload).toHaveBeenCalledOnce();
  expect(client.getQueryData(key)).toEqual([added]);
});

it('never replays an unconfirmed deletion when the student signs in again', async () => {
  const response = Promise.withResolvers<SolutionAnswer[]>();
  vi.mocked(solutionsApi.remove).mockReturnValueOnce(response.promise).mockResolvedValue([empty]);
  const { client, result } = photoQueue(added);
  await waitFor(() => expect(result.current.ready).toBe(true));
  act(() => { void result.current.remove(id, id); });
  const pending = result.current.flush();
  await waitFor(() => expect(solutionsApi.remove).toHaveBeenCalledOnce());
  client.setQueryData(authQueryKeys.session(), null);
  await act(async () => { response.reject(new TypeError('offline')); await pending; });
  client.setQueryData(authQueryKeys.session(), { user: { id: 'first', role: 'student' } });
  await act(async () => { await result.current.retry(); });
  expect(solutionsApi.remove).toHaveBeenCalledOnce();
});
it('uploads several pages serially with current revisions and displays only confirmed photos', async () => {
  vi.mocked(solutionsApi.upload).mockResolvedValueOnce([added]).mockResolvedValueOnce([{ ...added, revision: 2, photos: [...added.photos, { ...added.photos[0], id: '00000000-0000-4000-8000-000000000002' }] }]);
  show();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Добавить фото' })).toBeEnabled());
  fireEvent.drop(screen.getByRole('button', { name: 'Добавить фото' }).closest('[aria-busy]')!, { dataTransfer: { files: [new File(['abc'], '1.png', { type: 'image/png' }), new File(['def'], '2.png', { type: 'image/png' })] } });
  await screen.findByRole('button', { name: 'Открыть фото 2' });
  expect(vi.mocked(solutionsApi.upload).mock.calls.map((call) => call[5].revision)).toEqual([0, 1]);
  expect(screen.getByText('Ожидает проверки')).toBeVisible();
});
it('retains the current photo on failed replacement and repeats the same file id', async () => {
  vi.mocked(solutionsApi.upload).mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue([added]);
  show(added);
  await openPhotoMenu();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Заменить фото' }));
  const input = screen.getByLabelText('Выбрать фотографии решения');
  expect(input).not.toHaveAttribute('multiple');
  fireEvent.change(input, { target: { files: [new File(['abc'], 'new.png', { type: 'image/png' })] } });
  fireEvent.click(await screen.findByRole('button', { name: 'Повторить' }));
  await waitFor(() => expect(solutionsApi.upload).toHaveBeenCalledTimes(2));
  const calls = vi.mocked(solutionsApi.upload).mock.calls;
  expect(calls[0][3]).toBe(calls[1][3]);
  expect(calls[0][5]).toMatchObject({ replaceId: id, revision: 1 });
  expect(screen.getByRole('button', { name: 'Открыть фото 1' })).toBeVisible();
});
it('rejects unsupported files and does not offer changes for a locked answer', async () => {
  const first = show();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Добавить фото' })).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Выбрать фотографии решения'), { target: { files: [new File(['x'], 'photo.heic', { type: 'image/heic' })] } });
  expect(screen.getByRole('alert')).toHaveTextContent('JPG, PNG или WebP');
  expect(solutionsApi.upload).not.toHaveBeenCalled();
  first.unmount(); show({ ...added, locked: true });
  await screen.findByText('Проверено');
  expect(screen.queryByRole('button', { name: 'Действия с фото 1' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Добавить фото' })).not.toBeInTheDocument();
});
it('shows a published legacy zero score inline', async () => {
  const first = show({ ...added, publishedReview: null });
  await screen.findByText('Ожидает проверки');
  expect(screen.queryByRole('link', { name: 'Разбор решения · PDF' })).not.toBeInTheDocument();
  expect(screen.queryByText('Эталонное решение')).not.toBeInTheDocument();
  first.unmount();
  show({ ...added, locked: true, publishedReview: { points: 0, revision: 1, reportUrl: '/assessment-solutions/report.pdf' } });
  expect(await screen.findByText('Баллы: 0 из 2')).toBeVisible();
  expect(screen.queryByText('Эталонное решение')).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Разбор решения · PDF' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Добавить фото' })).not.toBeInTheDocument();
});

it('identifies published photos by position and omits the repeated submission status', async () => {
  const first = added.photos[0];
  show({ ...added, locked: true, photos: [first, { ...first, id: '00000000-0000-4000-8000-000000000002' }],
    publishedReview: { points: 2, revision: 1, feedback: { examDeductions: [], teacherCriteria: [] } } });
  expect(await screen.findByRole('button', { name: 'Открыть фото вашего решения, 1 из 2' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Открыть фото вашего решения, 2 из 2' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Ваше решение' })).not.toBeInTheDocument();
  expect(screen.queryByText('Проверено')).not.toBeInTheDocument();
});

it('names the extra photo count on the last visible attachment only', async () => {
  const photos = Array.from({ length: 5 }, () => ({ ...added.photos[0], id: crypto.randomUUID() }));
  show({ ...added, locked: true, photos,
    publishedReview: { points: 2, revision: 1, feedback: { examDeductions: [], teacherCriteria: [] } } });
  const badge = await screen.findByText('+1');
  expect(badge.closest('button')).toHaveAccessibleName('Открыть фото вашего решения, 4 из 5, +1 фото');
  expect(screen.getAllByRole('button', { name: /^Открыть фото вашего решения/ })).toHaveLength(4);
  expect(screen.getByRole('button', { name: 'Открыть фото вашего решения, 3 из 5' })).toBeVisible();
});

it('opens a published reference inline with its protected images', async () => {
  const imagePath = '/student/assessment-works/work/items/task/images/graph.png';
  show({ ...added, locked: true, publishedReview: { points: 0, revision: 1, reportUrl: '/review.pdf',
    referenceSolution: { markdown: 'Ход решения.\n\n![Схема](images/graph.png)', images: { 'images/graph.png': imagePath } } } });
  const summary = await screen.findByText('Эталонное решение');
  expect(screen.queryByText('Ход решения.')).not.toBeInTheDocument();
  fireEvent.click(summary);
  expect(await screen.findByText('Ход решения.')).toBeVisible();
  const picture = screen.getByRole('img', { name: 'Схема' });
  expect(picture).toHaveAttribute('src', `${process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000'}${imagePath}`);
  expect(picture).toHaveAttribute('crossorigin', 'use-credentials');
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть решение' }));
  await waitFor(() => expect(picture).not.toBeInTheDocument());
  expect(summary).toHaveFocus();
  expect(screen.queryByRole('link', { name: 'Разбор решения · PDF' })).not.toBeInTheDocument();
});

it('refreshes a published review on return, but does not refetch over an upload in flight', async () => {
  show(added);
  await screen.findByText('Ожидает проверки');
  let finishUpload!: (value: SolutionAnswer[]) => void;
  vi.mocked(solutionsApi.upload).mockImplementation(() => new Promise((resolve) => { finishUpload = resolve; }));
  fireEvent.change(screen.getByLabelText('Выбрать фотографии решения'), { target: { files: [new File(['abc'], '2.png', { type: 'image/png' })] } });
  await waitFor(() => expect(solutionsApi.upload).toHaveBeenCalledOnce());
  act(() => { focusManager.setFocused(false); focusManager.setFocused(true); });
  expect(solutionsApi.list).toHaveBeenCalledOnce();
  await act(async () => { finishUpload([{ ...added, revision: 2 }]); });
  vi.mocked(solutionsApi.list).mockResolvedValue([{ ...added, revision: 2, locked: true, publishedReview: { points: 1, revision: 1, reportUrl: '/review.pdf' } }]);
  act(() => { focusManager.setFocused(false); focusManager.setFocused(true); });
  expect(await screen.findByText('Баллы: 1 из 2')).toBeVisible();
  act(() => focusManager.setFocused(undefined));
});

it('confirms a photo deletion, leaves it on cancellation, and retries the same photo after a failure', async () => {
  vi.mocked(solutionsApi.remove).mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue([{ ...empty, revision: 2 }]);
  show(added);
  await openPhotoMenu();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Удалить фото' }));
  expect(solutionsApi.remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  expect(screen.getByRole('button', { name: 'Открыть фото 1' })).toBeVisible();
  await openPhotoMenu();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Удалить фото' }));
  fireEvent.click(screen.getByRole('button', { name: 'Удалить фото' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось выполнить действие');
  fireEvent.click(screen.getByRole('button', { name: 'Удалить фото' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(solutionsApi.remove).toHaveBeenCalledTimes(2);
  expect(vi.mocked(solutionsApi.remove).mock.calls[0]).toEqual(vi.mocked(solutionsApi.remove).mock.calls[1]);
  expect(screen.queryByRole('button', { name: 'Открыть фото 1' })).not.toBeInTheDocument();
});

it('does not retry a failed deletion on leave after the student cancels the confirmation', async () => {
  const onLeave = vi.fn();
  vi.mocked(solutionsApi.remove).mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue([{ ...empty, revision: 2 }]);
  show(added, onLeave);
  await openPhotoMenu();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Удалить фото' }));
  fireEvent.click(screen.getByRole('button', { name: 'Удалить фото' }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  fireEvent.click(screen.getByRole('button', { name: 'К работам' }));
  await waitFor(() => expect(onLeave).toHaveBeenCalledWith(true));
  expect(solutionsApi.remove).toHaveBeenCalledOnce();
  expect(screen.getByRole('button', { name: 'Открыть фото 1' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Добавить фото' })).toBeEnabled();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it.each(['deleted', 'retained'])('requires a fresh list after both DELETE and read fail (%s)', async outcome => {
  const remove = vi.mocked(solutionsApi.remove).mockRejectedValueOnce(new TypeError('lost reply'));
  show(added);
  await openPhotoMenu();
  const list = vi.mocked(solutionsApi.list).mockRejectedValueOnce(new TypeError('read failed'))
    .mockResolvedValue(outcome === 'deleted' ? [{ ...empty, revision: 2 }] : [added]);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Удалить фото' }));
  fireEvent.click(screen.getByRole('button', { name: 'Удалить фото' }));
  await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(screen.getByRole('button', { name: 'Добавить фото' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Удалить фото' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Обновить список фото' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Добавить фото' })).toBeEnabled());
  expect(list).toHaveBeenCalledTimes(3);
  expect(remove).toHaveBeenCalledOnce();
  if (outcome === 'deleted') expect(screen.getByText('Фото ещё не добавлены')).toBeVisible();
  else expect(screen.getByRole('button', { name: 'Действия с фото 1' })).toBeEnabled();
});

it('does not delete from an old dialog if a newer read removed the selected photo', async () => {
  const client = new QueryClient();
  vi.mocked(solutionsApi.list).mockResolvedValue([added]);
  render(<QueryClientProvider client={client}><Harness /></QueryClientProvider>);
  await openPhotoMenu();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Удалить фото' }));
  act(() => client.setQueryData(solutionQueryKeys.studentAnswers(id), [{ ...empty, revision: 2 }]));
  const confirm = screen.queryByRole('button', { name: 'Удалить фото' });
  if (confirm) fireEvent.click(confirm);
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(solutionsApi.remove).not.toHaveBeenCalled();
});

it('refreshes the photo list if the server deleted the photo but the response was lost', async () => {
  vi.mocked(solutionsApi.remove).mockRejectedValueOnce(new TypeError('response lost'));
  show(added);
  await openPhotoMenu();
  vi.mocked(solutionsApi.list).mockResolvedValue([{ ...empty, revision: 2 }]);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Удалить фото' }));
  fireEvent.click(screen.getByRole('button', { name: 'Удалить фото' }));
  await screen.findByText('Фото ещё не добавлены');
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(solutionsApi.remove).toHaveBeenCalledOnce();
});

it.each(['add', 'replace'])('accepts a lost %s acknowledgement from the refreshed list without resending the file', async (kind) => {
  const replacing = kind === 'replace';
  const { result } = photoQueue(replacing ? added : empty);
  await waitFor(() => expect(result.current.ready).toBe(true));
  const first = new File(['one'], '1.png');
  const next = new File(['two'], '2.png');
  vi.mocked(solutionsApi.upload).mockRejectedValueOnce(new TypeError('lost response'));
  act(() => result.current.add(id, replacing ? [first] : [first, next], replacing ? id : undefined));
  await waitFor(() => expect(result.current.error).toBeTruthy());
  const photoId = vi.mocked(solutionsApi.upload).mock.calls[0][3];
  const confirmed = { ...added, revision: 7, photos: [{ ...added.photos[0], id: photoId }] };
  vi.mocked(solutionsApi.list).mockResolvedValue([confirmed]);
  vi.mocked(solutionsApi.upload).mockImplementation(async (_owner, _, __, newId, file) => {
    if (file !== next) throw new TypeError('duplicate upload');
    return [{ ...confirmed, revision: 8, photos: [...confirmed.photos, { ...added.photos[0], id: newId }] }];
  });

  await act(async () => { await result.current.retry(); });

  const requests = vi.mocked(solutionsApi.upload).mock.calls;
  expect(requests.map(call => call[4].name)).toEqual(replacing ? ['1.png'] : ['1.png', '2.png']);
  if (!replacing) expect(requests[1][5].revision).toBe(7);
  await waitFor(() => expect(result.current.dirty).toBe(false));
  expect(result.current.error).toBeNull();
  expect(result.current.uploads.every(item => item.status === 'uploaded')).toBe(true);
  expect(result.current.answers[0].photos[0].id).toBe(photoId);
});

it('shows each file state, stops at the failed file and resumes without uploading accepted files again', async () => {
  let finish!: (value: SolutionAnswer[]) => void;
  vi.mocked(solutionsApi.upload).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
    .mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce([{ ...added, revision: 2 }]).mockResolvedValueOnce([{ ...added, revision: 3 }]);
  show();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Добавить фото' })).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Выбрать фотографии решения'), { target: { files: [1, 2, 3].map((n) => new File(['abc'], `page-${n}.png`, { type: 'image/png' })) } });
  const queue = screen.getByRole('list', { name: 'Очередь загрузки фотографий' });
  await waitFor(() => expect(queue).toHaveTextContent('page-1.pngЗагружается…'));
  expect(queue).toHaveTextContent('page-2.pngВ очереди');
  expect(queue).toHaveTextContent('page-3.pngВ очереди');
  await act(async () => finish([added]));
  await screen.findByText('Не загружено');
  expect(screen.getByText('Загружено файлов: 1 из 3')).toBeVisible();
  expect(solutionsApi.upload).toHaveBeenCalledTimes(2);
  const failedId = vi.mocked(solutionsApi.upload).mock.calls[1][3];
  expect(screen.getByRole('button', { name: 'Открыть фото 1' })).toBeVisible();
  vi.mocked(solutionsApi.list).mockResolvedValue([added]);
  fireEvent.click(screen.getByRole('button', { name: 'Обновить фото и повторить' }));
  await screen.findByText('Загружено файлов: 3 из 3');
  const calls = vi.mocked(solutionsApi.upload).mock.calls;
  expect(calls.map((call) => call[4].name)).toEqual(['page-1.png', 'page-2.png', 'page-2.png', 'page-3.png']);
  expect(calls[2][3]).toBe(failedId);
  expect(calls.map((call) => call[5].revision)).toEqual([0, 1, 1, 2]);
});

it('keeps pending files when refreshing fails and discards only files that were not accepted', async () => {
  vi.mocked(solutionsApi.upload).mockResolvedValueOnce([added]).mockRejectedValue(new TypeError('offline'));
  show();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Добавить фото' })).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Выбрать фотографии решения'), { target: { files: [1, 2].map((n) => new File(['abc'], `page-${n}.png`, { type: 'image/png' })) } });
  await screen.findByText('Не загружено');
  vi.mocked(solutionsApi.list).mockRejectedValue(new TypeError('offline'));
  fireEvent.click(screen.getByRole('button', { name: 'Обновить фото и повторить' }));
  await waitFor(() => expect(solutionsApi.list).toHaveBeenCalledTimes(2));
  expect(solutionsApi.upload).toHaveBeenCalledTimes(2);
  expect(screen.getByText('page-2.png')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Убрать незагруженные' }));
  expect(screen.queryByText('page-2.png')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Открыть фото 1' })).toBeVisible();
  expect(solutionsApi.remove).not.toHaveBeenCalled();
});

it('refreshes a submitted photo answer while the student is waiting on the page', async () => {
  vi.useFakeTimers();
  try {
    show(added);
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByText('Ожидает проверки')).toBeVisible();
    vi.mocked(solutionsApi.list).mockResolvedValue([{ ...added, locked: true, publishedReview: { points: 0, revision: 1,
      reportUrl: '/review.pdf', referenceSolution: { markdown: 'Ход решения', images: {} } } }]);
    await act(() => vi.advanceTimersByTimeAsync(15010));
    expect(screen.getByText('Эталонное решение')).toBeVisible();
    const requests = vi.mocked(solutionsApi.list).mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(30000));
    expect(solutionsApi.list).toHaveBeenCalledTimes(requests);
  } finally {
    vi.useRealTimers();
  }
});

it.each([
  { points: 1, met: true, awarded: false },
  { points: 3, met: false, awarded: false },
  { points: 3, met: true, awarded: true },
])('shows the teacher mark for full points and completed criteria ($points, $met)', async ({ points, met, awarded }) => {
  show({ ...added, maxPoints: 3, examTaskNumber: 24, locked: true, publishedReview: { points, revision: 1,
    feedback: { examDeductions: points === 3 ? [] : ['Пропущена подстановка времени.'], teacherCriteria: [{ text: 'Пояснение выбора оси.', met }] } } });
  await screen.findByText(`Баллы: ${points} из 3`);
  expect(Boolean(screen.queryByRole('region', { name: 'Разбор решения' }))).toBe(points < 3 || !met);
  expect(Boolean(screen.queryByRole('heading', { name: /Критерии ЕГЭ.*задание 24/ }))).toBe(points < 3);
  expect(Boolean(screen.queryByText('Пояснение выбора оси.'))).toBe(!met);
  expect(screen.getByText(`Баллы: ${points} из 3`)).toBeInTheDocument();
  expect(Boolean(screen.queryByRole('img', { name: 'Все критерии преподавателя выполнены' }))).toBe(awarded);
});

it.each(['kept', 'removed', 'locked'])('explains a delayed refresh before deleting a photo (%s)', async outcome => {
  const client = new QueryClient();
  const refresh = Promise.withResolvers<SolutionAnswer[]>();
  vi.mocked(solutionsApi.list).mockResolvedValueOnce([added]).mockReturnValueOnce(refresh.promise);
  const remove = vi.mocked(solutionsApi.remove).mockResolvedValue([{ ...empty, revision: 3 }]);
  render(<QueryClientProvider client={client}><Harness /></QueryClientProvider>);
  await openPhotoMenu();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Удалить фото' }));
  const read = client.refetchQueries({ queryKey: solutionQueryKeys.studentAnswers(id) });
  await waitFor(() => expect(solutionsApi.list).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole('button', { name: 'Удалить фото' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Список фотографий обновляется');
  expect(screen.getByRole('alertdialog')).toBeVisible();
  expect(remove).not.toHaveBeenCalled();
  await act(async () => {
    refresh.resolve([{ ...(outcome === 'removed' ? empty : added), revision: 2, locked: outcome === 'locked' }]);
    await read;
  });
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Удалить фото' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  if (outcome === 'kept') {
    expect(remove).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledWith(null, id, id, id, 2);
  } else expect(remove).not.toHaveBeenCalled();
});
