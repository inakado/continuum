import { onlineManager, QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionHidden } from '@/components/ui/SessionPortal';
import { teacherLibraryQueryKeys } from '@/lib/query/keys';
import { ApiError } from '@/lib/api/client';
import type { LibrarySection, TeacherLibrary, SectionDeletionPreview } from '@continuum/shared';
import LibraryDeleteAction from './LibraryDeleteAction';
import { teacherLibraryApi } from './teacher-library.api';

vi.mock('./teacher-library.api', () => ({ teacherLibraryApi: { delete: vi.fn(), getSectionPreview: vi.fn(), getLesson: vi.fn() } }));
const target = { kind: 'pdf' as const, id: 'lesson', expectedIds: ['version-1'] };
function view() {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}><LibraryDeleteAction target={target} title="Конспект.pdf" /></QueryClientProvider>);
}
describe('подтверждение удаления библиотеки', () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => onlineManager.setOnline(true));
  it.each(['format', 'title', 'unavailable', 'versions', 'read-failed', 'draft', 'same', 'conflict'])('сверяет раздел до удаления (%s)', async (change) => {
    const initial: LibrarySection = {
      id: 'group', gradeBand: 'grade_9', title: 'Энергия', description: null, status: 'draft', sortOrder: 0,
      lessons: [{ id: 'row', title: 'Газ', description: null, status: 'draft', sortOrder: 0,
        formats: { pdf: false, interactive: false, tasks: false } }],
    };
    const current = structuredClone(initial);
    if (change === 'format') current.lessons[0].formats.pdf = true;
    if (change === 'title') current.lessons[0].title = 'Работа газа';
    const preview = { section: initial, versionCount: change === 'draft' ? 1 : 0, revision: 'a'.repeat(64) };
    const read = vi.mocked(teacherLibraryApi.getSectionPreview);
    if (change === 'read-failed') read.mockRejectedValueOnce(new TypeError('offline'));
    else read.mockResolvedValueOnce(preview);
    if (change === 'unavailable') read.mockRejectedValue(new TypeError('offline'));
    else read.mockResolvedValue({ ...preview, section: current, revision: change === 'versions' ? 'b'.repeat(64) : preview.revision });
    if (change === 'conflict') {
      vi.mocked(teacherLibraryApi.delete).mockRejectedValue(new ApiError(409, 'Изменение', 'LIBRARY_CONTENT_CHANGED'));
    } else vi.mocked(teacherLibraryApi.delete).mockResolvedValue({ id: initial.id });
    const client = new QueryClient();
    const action = (section: LibrarySection) => <QueryClientProvider client={client}>
      <LibraryDeleteAction target={{ kind: 'section', id: initial.id, expectedIds: ['row'], section }} title={initial.title} />
    </QueryClientProvider>;
    const { rerender } = render(action(initial));
    fireEvent.click(screen.getByRole('button', { name: /Удалить раздел/ }));
    rerender(action(current));
    const confirm = screen.getByRole('button', { name: 'Удалить раздел' });
    if (change === 'read-failed') {
      await screen.findByRole('alert');
      expect(confirm).toBeDisabled();
      expect(teacherLibraryApi.delete).not.toHaveBeenCalled();
      return;
    }
    await waitFor(() => expect(confirm).toBeEnabled());
    if (change === 'draft') expect(screen.getByRole('status')).toHaveTextContent('Версий файлов — 1');
    fireEvent.click(confirm);
    if (change === 'same' || change === 'draft') {
      await waitFor(() => expect(teacherLibraryApi.delete).toHaveBeenCalledOnce());
      expect(teacherLibraryApi.delete).toHaveBeenCalledWith(null, {
        kind: 'section', id: initial.id, expectedIds: ['row'], expectedRevision: preview.revision,
      }, expect.anything());
    } else {
      await screen.findByRole('alert');
      expect(teacherLibraryApi.delete).toHaveBeenCalledTimes(change === 'conflict' ? 1 : 0);
      if (change !== 'unavailable') {
        expect(screen.getByRole('dialog')).toHaveAccessibleName('Раздел изменился');
        expect(screen.getByRole('alert')).toHaveTextContent('Удаление отменено. Проверьте материалы.');
        expect(screen.getByRole('button', { name: 'Закрыть' })).toHaveFocus();
        expect(screen.queryByRole('button', { name: 'Удалить раздел' })).not.toBeInTheDocument();
      }
    }
    expect(read).toHaveBeenCalledTimes(2);
  });
  it.each(['stale', 'missing'])('обновляет устаревший каталог уже при открытии окна (%s)', async change => {
    const section: LibrarySection = {
      id: 'group', gradeBand: 'grade_9', title: 'Раздел', description: null, status: 'draft', sortOrder: 0, lessons: [],
    };
    const fresh = { ...section, title: 'Новый раздел' };
    const read = vi.mocked(teacherLibraryApi.getSectionPreview);
    if (change === 'missing') read.mockRejectedValueOnce(new ApiError(404, 'Раздел не найден.'));
    read.mockResolvedValue({ section: fresh, revision: 'c'.repeat(64), versionCount: 0 });
    const client = new QueryClient();
    const reload = vi.fn(async () => ({ gradeBands: [{ code: fresh.gradeBand, sections: change === 'missing' ? [] : [fresh] }] }));
    const observer = new QueryObserver(client, {
      queryKey: teacherLibraryQueryKeys.all(), queryFn: reload, staleTime: Infinity,
      initialData: { gradeBands: [{ code: section.gradeBand, sections: [section] }] },
    });
    const unsubscribe = observer.subscribe(() => {});
    const action = (row: LibrarySection) => <QueryClientProvider client={client}>
      <LibraryDeleteAction title={row.title} target={{ kind: 'section', id: row.id, section: row, expectedIds: [] }} />
    </QueryClientProvider>;
    const { rerender } = render(action(section));
    fireEvent.click(screen.getByRole('button', { name: /Удалить раздел/ }));
    await screen.findByRole('alert');
    expect(reload).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Удалить раздел' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    unsubscribe();
    if (change === 'stale') {
      rerender(action(fresh));
      fireEvent.click(screen.getByRole('button', { name: /Удалить раздел «Новый раздел»/ }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Удалить раздел' })).toBeEnabled());
    }
    expect(teacherLibraryApi.delete).not.toHaveBeenCalled();
  });
  it.each(['unmount', 'verification', 'disconnect'])('отменяет удаление при %s во время итоговой сверки', async change => {
    const section: LibrarySection = {
      id: 'group', gradeBand: 'grade_9', title: 'Раздел', description: null, status: 'draft', sortOrder: 0,
      lessons: [{ id: 'row', title: 'Ток', description: null, status: 'draft', sortOrder: 0,
        formats: { pdf: false, interactive: false, tasks: false } }],
    };
    const current = { section, versionCount: 0, revision: 'a'.repeat(64) };
    const gate = Promise.withResolvers<SectionDeletionPreview>();
    vi.mocked(teacherLibraryApi.getSectionPreview).mockResolvedValueOnce(current).mockReturnValueOnce(gate.promise);
    vi.mocked(teacherLibraryApi.delete).mockResolvedValue({ id: section.id });
    const client = new QueryClient();
    const action = (hidden: boolean) => <QueryClientProvider client={client}><SessionHidden value={hidden}>
      <LibraryDeleteAction title={section.title} target={{ kind: 'section', id: section.id, section, expectedIds: ['row'] }} />
    </SessionHidden></QueryClientProvider>;
    const { rerender, unmount } = render(action(false));
    fireEvent.click(screen.getByRole('button', { name: /Удалить раздел/ }));
    const confirm = screen.getByRole('button', { name: 'Удалить раздел' });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    await waitFor(() => expect(teacherLibraryApi.getSectionPreview).toHaveBeenCalledTimes(2));
    if (change === 'unmount') unmount();
    if (change === 'verification') { rerender(action(true)); rerender(action(false)); }
    if (change === 'disconnect') { onlineManager.setOnline(false); onlineManager.setOnline(true); }
    await act(async () => gate.resolve(current));
    await waitFor(() => expect(client.isMutating()).toBe(0));
    expect(teacherLibraryApi.delete).not.toHaveBeenCalled();
    if (change !== 'unmount') expect(await screen.findByRole('alert')).toBeVisible();
  });
  it('после удаления занятия не запрашивает его снова и сохраняет соседнее в каталоге', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const lesson = { title: 'Газ', status: 'draft', description: null, sortOrder: 0,
      formats: { pdf: false, tasks: false, interactive: false } } as const;
    const section: LibrarySection = { ...lesson, title: 'Раздел', id: 'group', gradeBand: 'grade_9',
      lessons: [{ ...lesson, id: 'row' }, { ...lesson, id: 'next' }] };
    const key = teacherLibraryQueryKeys.all();
    client.setQueryData<TeacherLibrary>(key, { gradeBands: [{ code: section.gradeBand, sections: [section] }] });
    const detailKey = teacherLibraryQueryKeys.lesson('row');
    client.setQueryData(detailKey, 'previous');
    client.setQueryData(teacherLibraryQueryKeys.lesson('next'), 'keep');
    const getRemoved = vi.fn().mockResolvedValue('404');
    const stop = new QueryObserver(client, { queryKey: detailKey, queryFn: getRemoved, staleTime: Infinity }).subscribe(() => {});
    vi.mocked(teacherLibraryApi.delete).mockResolvedValue({ id: 'row' });
    render(<QueryClientProvider client={client}>
      <LibraryDeleteAction title={lesson.title} target={{ kind: 'lesson', id: 'row', expectedIds: [] }} />
    </QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: /Удалить занятие/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить занятие' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    stop();
    expect(getRemoved).not.toHaveBeenCalled();
    expect(client.getQueryData(detailKey)).toBeUndefined();
    expect(client.getQueryData(teacherLibraryQueryKeys.lesson('next'))).toBe('keep');
    expect(client.getQueryData<TeacherLibrary>(key)?.gradeBands[0].sections[0].lessons.map(({ id }) => id)).toEqual(['next']);
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  });
  it('отменяет единый запрос состава раздела из девяти занятий', async () => {
    const section: LibrarySection = {
      id: 'group', gradeBand: 'grade_9', title: 'Ток', description: null, status: 'draft', sortOrder: 0,
      lessons: Array.from({ length: 9 }, (_, index) => ({
        id: String(index), title: 'Урок', description: null, status: 'draft' as const, sortOrder: index,
        formats: { pdf: false, interactive: false, tasks: false },
      })),
    };
    const pending = Promise.withResolvers<void>();
    vi.mocked(teacherLibraryApi.getSectionPreview).mockImplementation(async () => {
      await pending.promise;
      return { section, versionCount: 0, revision: 'a'.repeat(64) };
    });
    render(<QueryClientProvider client={new QueryClient()}>
      <LibraryDeleteAction target={{ kind: 'section', id: section.id, section,
        expectedIds: section.lessons.map(({ id }) => id) }} title={section.title} />
    </QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: /Удалить раздел/ }));
    await waitFor(() => expect(teacherLibraryApi.getSectionPreview).toHaveBeenCalledOnce());
    expect(screen.getByRole('button', { name: 'Удалить раздел' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(vi.mocked(teacherLibraryApi.getSectionPreview).mock.calls.every(([, s]) => s?.aborted)).toBe(true));
    await act(async () => pending.resolve());
    expect(teacherLibraryApi.getSectionPreview).toHaveBeenCalledOnce();
    expect(teacherLibraryApi.delete).not.toHaveBeenCalled();
  });
  it('позволяет отменить удаление без сети и не отправляет его при подключении', async () => {
    view(); fireEvent.click(screen.getByRole('button', { name: /Удалить конспект PDF/ }));
    onlineManager.setOnline(false);
    fireEvent.click(screen.getByRole('button', { name: 'Удалить конспект PDF' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/сети/);
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await act(async () => onlineManager.setOnline(true));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(teacherLibraryApi.delete).not.toHaveBeenCalled();
  });
  it('сохраняет тип, название и состав из открытого подтверждения при обновлении каталога', async () => {
    const client = new QueryClient();
    const action = (kind: 'pdf' | 'lesson') => <QueryClientProvider client={client}>
      <LibraryDeleteAction target={kind === 'pdf' ? target : { kind, id: 'next', expectedIds: [] }}
        title={kind === 'pdf' ? 'Силы.pdf' : 'Равновесие'} />
    </QueryClientProvider>;
    const { rerender } = render(action('pdf'));
    fireEvent.click(screen.getByRole('button', { name: /Удалить конспект PDF/ }));
    rerender(action('lesson'));
    const dialog = screen.getByRole('dialog', { name: 'Удалить конспект PDF?' });
    expect(dialog).toHaveTextContent('Все версии файла «Силы.pdf» будут удалены.');
    vi.mocked(teacherLibraryApi.delete).mockResolvedValue({ id: target.id });
    fireEvent.click(screen.getByRole('button', { name: 'Удалить конспект PDF' }));
    await waitFor(() => expect(teacherLibraryApi.delete).toHaveBeenCalledWith(null, target, expect.anything()));
  });
  it('фокусирует отмену и не удаляет без подтверждения', async () => {
    view(); fireEvent.click(screen.getByRole('button', { name: /Удалить конспект PDF/ }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Все версии');
    expect(screen.getByRole('button', { name: 'Отмена' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(teacherLibraryApi.delete).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
  it('не возвращает фокус за диалог при быстром повторном открытии', async () => {
    view();
    const trigger = screen.getByRole('button', { name: /Удалить конспект PDF/ });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    const restored = vi.fn();
    trigger.addEventListener('focus', restored);
    fireEvent.click(trigger);
    // Radix restores focus on the next task, after a second dialog may already have opened.
    await act(async () => new Promise<void>(resolve => setTimeout(resolve, 0)));
    expect(restored).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Отмена' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(teacherLibraryApi.delete).not.toHaveBeenCalled();
  });
  it('передаёт подтвержденный список и закрывается после успеха', async () => {
    vi.mocked(teacherLibraryApi.delete).mockResolvedValue({ id: target.id });
    view(); fireEvent.click(screen.getByRole('button', { name: /Удалить конспект PDF/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить конспект PDF' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(teacherLibraryApi.delete).toHaveBeenCalledWith(null, target, expect.anything());
  });
  it('оставляет диалог открытым при ошибке и позволяет повторить', async () => {
    vi.mocked(teacherLibraryApi.delete).mockRejectedValue(new Error('Не удалось удалить'));
    view(); fireEvent.click(screen.getByRole('button', { name: /Удалить конспект PDF/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить конспект PDF' }));
    await screen.findByRole('alert');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Отмена' })).toBeEnabled();
  });
  it('не закрывается и не повторяет запрос, пока удаление не закончено', async () => {
    const pending = Promise.withResolvers<{ id: string }>();
    vi.mocked(teacherLibraryApi.delete).mockReturnValue(pending.promise);
    view(); fireEvent.click(screen.getByRole('button', { name: /Удалить конспект PDF/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить конспект PDF' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Удаляем…' })).toBeDisabled());
    expect(screen.getByRole('button', { name: 'Отмена' })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(teacherLibraryApi.delete).toHaveBeenCalledTimes(1);
    pending.resolve({ id: target.id });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
