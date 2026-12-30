import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LessonArtifact, LessonArtifactType, LessonSummary, LibrarySection } from '@continuum/shared';
import { SessionHidden } from '@/components/ui/SessionPortal';
import { teacherLibraryQueryKeys } from '@/lib/query/keys';
import { ApiError } from '@/lib/api/client';
import TeacherMaterialsScreen from './TeacherMaterialsScreen';
import { teacherLibraryApi } from './teacher-library.api';

vi.mock('@/features/teacher-shell/TeacherChrome', () => ({ default: () => null }));
vi.mock('./LibraryDeleteAction', () => ({ default: () => null }));
vi.mock('./teacher-library.api');

const lesson: LessonSummary = {
  id: 'lesson', title: 'Скорость', description: null, status: 'published', sortOrder: 0,
  formats: { pdf: true, interactive: true, tasks: true },
};
const section: LibrarySection = {
  id: 'section', gradeBand: 'grade_10_11', title: 'Кинематика', description: null, sortOrder: 0,
  status: 'published', lessons: [lesson],
};

function file(type: LessonArtifactType, version: number, status: LessonArtifact['status']): LessonArtifact {
  const zip = type === 'interactive';
  return {
    type, version, status, id: `${type}-${version}`, filename: `${type}-${version}.${zip ? 'zip' : 'pdf'}`,
    contentType: zip ? 'application/zip' : 'application/pdf', sizeBytes: 100,
    isActive: status === 'published', publishedAt: status === 'published' ? '2026-01-01T00:00:00Z' : null,
  };
}

beforeEach(() => {
  window.history.replaceState(null, '');
  vi.resetAllMocks();
  vi.mocked(teacherLibraryApi.getLibrary).mockResolvedValue({ gradeBands: [{ code: section.gradeBand, sections: [section] }] });
});
afterEach(() => { onlineManager.setOnline(true); vi.restoreAllMocks(); });

function view(artifacts: LessonArtifact[], status = lesson.status) {
  vi.mocked(teacherLibraryApi.getLesson).mockResolvedValue({ ...lesson, status, section, artifacts });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><TeacherMaterialsScreen /></QueryClientProvider>);
  return client;
}

const formats: LessonArtifactType[] = ['pdf', 'interactive', 'tasks_pdf'];

const publish = () => fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));

it.each(formats)('reloads a changed %s and waits for a new publication click', async (type) => {
  const first = file(type, 1, 'draft');
  const second = file(type, 2, 'draft');
  view([first]);
  await screen.findByText(first.filename);
  vi.mocked(teacherLibraryApi.getLesson).mockResolvedValue({ ...lesson, section, artifacts: [first, second] });
  publish();
  expect(await screen.findByRole('alert')).toHaveTextContent(/изменил/);
  expect(teacherLibraryApi.publishLesson).not.toHaveBeenCalled();
  expect(screen.getByText(second.filename)).toBeVisible();
  if (type === 'interactive') expect(screen.getByRole('link', { name: 'Предпросмотр · Интерактивная лекция' })).toHaveAttribute('href', '/teacher/materials/interactive/' + second.id);
  publish();
  await waitFor(() => expect(teacherLibraryApi.publishLesson).toHaveBeenCalledOnce());
  expect(vi.mocked(teacherLibraryApi.getLesson).mock.invocationCallOrder[2]).toBeLessThan(vi.mocked(teacherLibraryApi.publishLesson).mock.invocationCallOrder[0]);
});

it('compares immutable IDs even when a re-upload has the same filename and version', async () => {
  const first = file('pdf', 1, 'draft');
  view([first]);
  await screen.findByText(first.filename);
  vi.mocked(teacherLibraryApi.getLesson).mockResolvedValue({ ...lesson, section, artifacts: [{ ...first, id: 'replacement' }] });
  publish();
  expect(await screen.findByRole('alert')).toHaveTextContent(/изменил/);
  expect(teacherLibraryApi.publishLesson).not.toHaveBeenCalled();
});

it('does not publish after a failed check and allows a fresh attempt', async () => {
  view([], 'draft');
  await screen.findByRole('button', { name: 'Опубликовать' });
  vi.mocked(teacherLibraryApi.getLesson).mockRejectedValueOnce(new TypeError('no response'));
  publish();
  expect(await screen.findByRole('alert')).toHaveTextContent(/проверить/);
  expect(teacherLibraryApi.publishLesson).not.toHaveBeenCalled();
  publish();
  await waitFor(() => expect(teacherLibraryApi.publishLesson).toHaveBeenCalledOnce());
});

it('reloads the current version on a server conflict during publication', async () => {
  const first = file('interactive', 1, 'draft');
  const second = file('interactive', 2, 'draft');
  view([first]);
  await screen.findByText(first.filename);
  vi.mocked(teacherLibraryApi.publishLesson).mockImplementationOnce(async () => {
    vi.mocked(teacherLibraryApi.getLesson).mockResolvedValue({ ...lesson, section, artifacts: [second, first] });
    throw new ApiError(409, 'Изменение', 'LIBRARY_CONTENT_CHANGED');
  });
  publish();
  expect(await screen.findByText(second.filename)).toBeVisible();
  expect(await screen.findByRole('alert')).toHaveTextContent(/изменил/);
  expect(teacherLibraryApi.publishLesson).toHaveBeenCalledOnce();
});

it('cancels publication if a session verification interrupts the final read', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const first = file('pdf', 1, 'draft');
  const row = { ...lesson, section, artifacts: [first] };
  const gate = Promise.withResolvers<typeof row>();
  vi.mocked(teacherLibraryApi.getLesson).mockResolvedValueOnce(row).mockReturnValueOnce(gate.promise).mockResolvedValue(row);
  const page = (hidden: boolean) => <QueryClientProvider client={client}>
    <SessionHidden value={hidden}><TeacherMaterialsScreen /></SessionHidden>
  </QueryClientProvider>;
  const { rerender } = render(page(false));
  await screen.findByText(first.filename);
  publish();
  await waitFor(() => expect(teacherLibraryApi.getLesson).toHaveBeenCalledTimes(2));
  rerender(page(true));
  rerender(page(false));
  await act(async () => gate.resolve(row));
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(teacherLibraryApi.publishLesson).not.toHaveBeenCalled();
  expect(await screen.findByRole('alert')).toBeVisible();
  publish();
  await waitFor(() => expect(teacherLibraryApi.publishLesson).toHaveBeenCalledOnce());
});

it.each(['leave', 'disconnect', 'refresh'])('does not publish after %s during the final read', async (action) => {
  const first = file('interactive', 1, 'draft');
  const gate = Promise.withResolvers<void>();
  const client = view([first]);
  await screen.findByText(first.filename);
  vi.mocked(teacherLibraryApi.getLesson).mockImplementationOnce(async () => {
    await gate.promise;
    return { ...lesson, section, artifacts: [first] };
  });
  publish();
  await waitFor(() => expect(teacherLibraryApi.getLesson).toHaveBeenCalledTimes(2));
  expect(screen.getByLabelText('Интерактивная лекция: выберите файл')).toBeDisabled();
  if (action === 'leave') fireEvent.click(screen.getByRole('button', { name: '7 класс' }));
  if (action === 'disconnect') { onlineManager.setOnline(false); onlineManager.setOnline(true); }
  if (action === 'refresh') {
    client.setQueryData(teacherLibraryQueryKeys.lesson(lesson.id), { ...lesson, section, artifacts: [first, file('interactive', 2, 'draft')] });
    await screen.findByText('interactive-2.zip');
  }
  await act(async () => gate.resolve());
  if (action === 'disconnect') expect(await screen.findByRole('alert')).toHaveTextContent(/соединени|сети/i);
  if (action === 'refresh') {
    expect(await screen.findByRole('alert')).toHaveTextContent(/изменил/);
    expect(screen.getByText('interactive-2.zip')).toBeVisible();
  }
  expect(teacherLibraryApi.publishLesson).not.toHaveBeenCalled();
});

it('does not trust a different lesson returned by the final read', async () => {
  const original = file('interactive', 1, 'draft');
  view([original]);
  await screen.findByText(original.filename);
  vi.mocked(teacherLibraryApi.getLesson).mockResolvedValue({ ...lesson, id: 'other', title: 'Другое занятие', section, artifacts: [] });
  publish();
  expect(await screen.findByRole('alert')).toHaveTextContent(/проверить/);
  expect(screen.getByText(original.filename)).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Другое занятие' })).toBeNull();
  expect(teacherLibraryApi.publishLesson).not.toHaveBeenCalled();
});

it('holds publication until the current upload finishes', async () => {
  const gate = Promise.withResolvers<LessonArtifact>();
  vi.mocked(teacherLibraryApi.uploadArtifact).mockReturnValue(gate.promise);
  view([], 'draft');
  const input = await screen.findByLabelText('Интерактивная лекция: выберите файл');
  fireEvent.change(input, { target: { files: [new File(['demo'], 'demo.zip')] } });
  await screen.findByText('Загружаем…');
  expect(screen.getByRole('button', { name: 'Опубликовать' })).toBeDisabled();
  await act(async () => gate.resolve(file('interactive', 1, 'draft')));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Опубликовать' })).toBeEnabled());
});

it('does not queue publication or upload while offline', async () => {
  view([], 'draft');
  const input = await screen.findByLabelText('Интерактивная лекция: выберите файл');
  onlineManager.setOnline(false);
  publish();
  await screen.findByRole('alert');
  fireEvent.change(input, { target: { files: [new File(['demo'], 'demo.zip')] } });
  await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
  await act(async () => onlineManager.setOnline(true));
  expect(teacherLibraryApi.uploadArtifact).not.toHaveBeenCalled();
  expect(teacherLibraryApi.publishLesson).not.toHaveBeenCalled();
});

it.each(['createSection', 'createLesson', 'updateSection', 'updateLesson'] as const)(
  'does not queue %s while offline and preserves the entered title', async (action) => {
    const editing = action.startsWith('update');
    const isSection = action.endsWith('Section');
    view([]);
    await screen.findByRole('button', { name: 'Переименовать занятие' });
    if (editing) fireEvent.click(screen.getByRole('button', { name: isSection ? 'Переименовать раздел «Кинематика»' : 'Переименовать занятие' }));
    else if (isSection) fireEvent.click(screen.getByRole('button', { name: 'Добавить раздел' }));
    const input = editing ? screen.getByDisplayValue(isSection ? section.title : lesson.title)
      : screen.getByRole('textbox', { name: isSection ? 'Название раздела' : 'Название нового занятия' });
    fireEvent.change(input, { target: { value: 'Механика' } });
    onlineManager.setOnline(false);
    fireEvent.click(screen.getByRole('button', { name: editing ? 'Сохранить' : isSection ? 'Создать' : 'Добавить' }));
    await screen.findByRole('alert');
    await act(async () => onlineManager.setOnline(true));
    expect(input).toHaveValue('Механика');
    expect(teacherLibraryApi[action]).not.toHaveBeenCalled();
  },
);

it('requires a fresh click after offline refusal to publish a section', async () => {
  vi.mocked(teacherLibraryApi.getLibrary).mockResolvedValue({ gradeBands: [{ code: section.gradeBand, sections: [{ ...section, status: 'draft' }] }] });
  view([]);
  await screen.findByRole('button', { name: 'Опубликовать' });
  onlineManager.setOnline(false);
  publish();
  await screen.findByRole('alert');
  await act(async () => onlineManager.setOnline(true));
  expect(teacherLibraryApi.publishSection).not.toHaveBeenCalled();
  publish();
  await waitFor(() => expect(teacherLibraryApi.publishSection).toHaveBeenCalledOnce());
});

it.each(formats)('ignores a historical %s draft when the latest version is published', async (type) => {
  const published = file(type, 2, 'published');
  view([file(type, 1, 'draft'), published]);
  expect(await screen.findByText(published.filename)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Опубликовать' })).not.toBeInTheDocument();
});

it.each(formats)('offers publication of a newer %s draft independently of other formats', async (type) => {
  const draft = file(type, 3, 'draft');
  const other = type === 'pdf' ? 'tasks_pdf' : 'pdf';
  view([file(other, 4, 'published'), draft, file(type, 2, 'published')]);
  expect(await screen.findByText(draft.filename)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Опубликовать' })).toBeEnabled();
});

it('allows publication of a draft lesson without files', async () => {
  view([], 'draft');
  expect(await screen.findByRole('button', { name: 'Опубликовать' })).toBeEnabled();
});

it('names the lesson title field for assistive technology', async () => {
  view([]);
  fireEvent.click(await screen.findByRole('button', { name: 'Переименовать занятие' }));
  expect(screen.getByRole('textbox', { name: 'Название занятия' })).toHaveValue(lesson.title);
});

it.each(['section', 'lesson'])('keeps the %s title editable and shows the failed rename until retry', async (kind) => {
  const isSection = kind === 'section';
  const target = isSection ? section : lesson;
  const update = isSection ? teacherLibraryApi.updateSection : teacherLibraryApi.updateLesson;
  const title = 'Новое название';
  vi.mocked(update).mockRejectedValueOnce(new TypeError('offline'));
  vi.mocked(teacherLibraryApi.updateSection).mockResolvedValue({ ...section, title });
  vi.mocked(teacherLibraryApi.updateLesson).mockResolvedValue({ ...lesson, title });
  view([]);
  const name = isSection ? 'Переименовать раздел «Кинематика»' : 'Переименовать занятие';
  fireEvent.click(await screen.findByRole('button', { name }));
  const input = screen.getByDisplayValue(target.title);
  fireEvent.change(input, { target: { value: title } });
  const save = screen.getByRole('button', { name: 'Сохранить' });
  fireEvent.click(save);
  expect(await screen.findByRole('alert')).toHaveTextContent(isSection ? 'Не удалось сохранить название раздела' : 'Не удалось сохранить название занятия');
  expect(input).toHaveValue(title);
  fireEvent.click(save);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument());
  expect(update).toHaveBeenCalledTimes(2);
  expect(update).toHaveBeenLastCalledWith(null, target.id, title);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('shows a failed section publication and permits retry without closing the section', async () => {
  vi.mocked(teacherLibraryApi.getLibrary).mockResolvedValue({ gradeBands: [{ code: section.gradeBand, sections: [{ ...section, status: 'draft' }] }] });
  vi.mocked(teacherLibraryApi.publishSection).mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue({ id: section.id, status: 'published' });
  view([]);
  const publish = await screen.findByRole('button', { name: 'Опубликовать' });
  fireEvent.click(publish);
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось опубликовать раздел');
  expect(screen.getByRole('list', { name: 'Занятия раздела «Кинематика»' })).toBeVisible();
  fireEvent.click(publish);
  await waitFor(() => expect(teacherLibraryApi.publishSection).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
});

it.each(['section', 'lesson'])('keeps the %s rename pending across closing and reopening its form', async (kind) => {
  const request = Promise.withResolvers<void>();
  vi.mocked(teacherLibraryApi.updateSection).mockImplementation(async () => { await request.promise; return section; });
  vi.mocked(teacherLibraryApi.updateLesson).mockImplementation(async () => { await request.promise; return lesson; });
  view([]);
  const name = kind === 'section' ? 'Переименовать раздел «Кинематика»' : 'Переименовать занятие';
  fireEvent.click(await screen.findByRole('button', { name }));
  fireEvent.change(screen.getByDisplayValue(kind === 'section' ? section.title : lesson.title), { target: { value: 'Скорость тела' } });
  const save = screen.getByRole('button', { name: 'Сохранить' });
  fireEvent.click(save);
  await waitFor(() => expect(save).toBeDisabled());
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  fireEvent.click(screen.getByRole('button', { name }));
  expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
  await act(async () => request.resolve());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Сохранить' })).toBeEnabled());
});

it('offers another read of the selected lesson when loading fails', async () => {
  vi.mocked(teacherLibraryApi.getLesson).mockRejectedValueOnce(new TypeError('offline'));
  view([]);
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Не удалось загрузить занятие');
  fireEvent.click(within(alert).getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByRole('heading', { name: lesson.title })).toBeVisible();
  expect(teacherLibraryApi.getLesson).toHaveBeenLastCalledWith(lesson.id);
});

it('warns about stale lesson data without closing the editor when refreshing fails', async () => {
  const client = view([]);
  fireEvent.click(await screen.findByRole('button', { name: 'Переименовать занятие' }));
  const input = screen.getByDisplayValue(lesson.title);
  fireEvent.change(input, { target: { value: 'Скорость тела' } });
  vi.mocked(teacherLibraryApi.getLesson).mockRejectedValueOnce(new TypeError('offline'));
  await client.invalidateQueries({ queryKey: teacherLibraryQueryKeys.lesson(lesson.id) });
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Не удалось обновить занятие');
  fireEvent.click(within(alert).getByRole('button', { name: 'Повторить' }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(input).toHaveValue('Скорость тела');
  expect(input).toBeVisible();
  expect(teacherLibraryApi.updateLesson).not.toHaveBeenCalled();
});

it.each(['createSection', 'createLesson'] as const)('rereads the catalog after an uncertain %s and confirms a repeat', async (action) => {
  const isSection = action === 'createSection';
  const title = 'Движение';
  const submit = isSection ? 'Создать' : 'Добавить';
  vi.mocked(teacherLibraryApi[action]).mockRejectedValueOnce(new TypeError('lost response'));
  vi.mocked(teacherLibraryApi.createSection).mockResolvedValue({ ...section, id: 'new', title });
  vi.mocked(teacherLibraryApi.createLesson).mockResolvedValue({ ...lesson, id: 'new', title });
  view([]);
  if (isSection) fireEvent.click(await screen.findByRole('button', { name: 'Добавить раздел' }));
  const input = await screen.findByRole('textbox', { name: isSection ? 'Название раздела' : 'Название нового занятия' });
  const create = screen.getByRole('button', { name: submit });
  fireEvent.change(input, { target: { value: title } });
  const reads = vi.mocked(teacherLibraryApi.getLibrary).mock.calls.length;
  fireEvent.click(create);
  expect(await screen.findByRole('alert')).toHaveTextContent(/Проверьте список/);
  expect(input).toHaveValue(title);
  expect(teacherLibraryApi.getLibrary).toHaveBeenCalledTimes(reads + 1);
  fireEvent.click(create);
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveAccessibleDescription(/Движение/);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
  expect(teacherLibraryApi[action]).toHaveBeenCalledOnce();
  fireEvent.click(create);
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Создать ещё раз' }));
  await waitFor(() => expect(teacherLibraryApi[action]).toHaveBeenCalledTimes(2));
});

it.each(['createSection', 'createLesson'] as const)('preserves earlier unconfirmed titles when the form submits another %s', async (action) => {
  const isSection = action === 'createSection';
  const titles = ['Оптика', 'Механика'];
  const create = vi.mocked(teacherLibraryApi[action]);
  create.mockRejectedValueOnce(new TypeError('first response lost'));
  if (isSection) vi.mocked(teacherLibraryApi.createSection).mockRejectedValueOnce(new TypeError('second response lost'))
    .mockResolvedValue({ ...section, id: 'new', title: titles[0] });
  else vi.mocked(teacherLibraryApi.createLesson).mockResolvedValue({ ...lesson, id: 'new', title: titles[1] });
  view([]);
  if (isSection) fireEvent.click(await screen.findByRole('button', { name: 'Добавить раздел' }));
  const field = await screen.findByRole('textbox', { name: isSection ? 'Название раздела' : 'Название нового занятия' });
  const submit = () => screen.getByRole('button', { name: isSection ? 'Создать' : 'Добавить' });
  const reads = vi.mocked(teacherLibraryApi.getLibrary).mock.calls.length;
  for (const [index, title] of titles.entries()) {
    fireEvent.change(field, { target: { value: title } });
    fireEvent.click(submit());
    await waitFor(() => expect(teacherLibraryApi.getLibrary).toHaveBeenCalledTimes(reads + index + 1));
    if (!index || isSection) await screen.findByRole('alert');
    else await waitFor(() => expect(field).toHaveValue(''));
  }
  fireEvent.change(field, { target: { value: titles[0] } });
  fireEvent.click(submit());
  expect(await screen.findByRole('alertdialog')).toHaveAccessibleDescription(/Оптика/);
  expect(create).toHaveBeenCalledTimes(2);
});

it('keeps checking an unreadable catalog instead of posting the same section twice', async () => {
  vi.mocked(teacherLibraryApi.createSection).mockRejectedValue(new ApiError(408, 'Таймаут'));
  view([]);
  fireEvent.click(await screen.findByRole('button', { name: 'Добавить раздел' }));
  vi.mocked(teacherLibraryApi.getLibrary).mockRejectedValue(new TypeError('offline'));
  const input = screen.getByRole('textbox', { name: 'Название раздела' });
  fireEvent.change(input, { target: { value: 'Оптика' } });
  fireEvent.click(screen.getByRole('button', { name: 'Создать' }));
  await screen.findByText('Не удалось загрузить материалы.');
  const create = screen.getByRole('button', { name: 'Создать' });
  expect(create).toBeDisabled();
  fireEvent.click(create);
  expect(teacherLibraryApi.createSection).toHaveBeenCalledOnce();
  expect(input).toHaveValue('Оптика');
});

it('announces a failed section creation and keeps its title', async () => {
  vi.mocked(teacherLibraryApi.createSection).mockRejectedValue(new ApiError(400, 'Некорректный раздел'));
  view([]);
  fireEvent.click(await screen.findByRole('button', { name: 'Добавить раздел' }));
  const input = screen.getByRole('textbox', { name: 'Название раздела' });
  fireEvent.change(input, { target: { value: 'Свет' } });
  fireEvent.click(screen.getByRole('button', { name: 'Создать' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось создать раздел');
  expect(input).toHaveValue('Свет');
});

it.each(formats)('closes the placeholder and lets the teacher retry opening the same %s after a failure', async (type) => {
  const tab = { location: { replace: vi.fn() }, close: vi.fn(), opener: window };
  vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
  vi.mocked(teacherLibraryApi.getArtifactView).mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue({ url: 'about:blank#material' });
  const material = file(type, 1, 'published');
  view([material]);
  const open = await screen.findByRole('button', { name: type === 'interactive' ? 'Скачать пакет' : /^Открыть PDF · / });
  fireEvent.click(open);
  expect(await screen.findByRole('alert')).toHaveTextContent(type === 'interactive' ? 'Не удалось скачать пакет' : 'Не удалось открыть PDF');
  expect(tab.close).toHaveBeenCalledOnce();
  expect(tab.location.replace).not.toHaveBeenCalled();
  expect(open).toBeEnabled();
  fireEvent.click(open);
  await waitFor(() => expect(tab.location.replace).toHaveBeenCalledWith('about:blank#material'));
  expect(teacherLibraryApi.getArtifactView).toHaveBeenLastCalledWith(material.id);
  expect(tab.opener).toBeNull();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it.each(['createLesson', 'createSection', 'updateLesson', 'updateSection'] as const)(
  'preserves newer typing when %s completes late', async (action) => {
    const isSection = action.endsWith('Section');
    const editing = action.startsWith('update');
    const first = 'Первое название';
    const next = 'Следующее название';
    const request = Promise.withResolvers<void>();
    const savedSection = async () => { await request.promise; return { ...section, title: first }; };
    const savedLesson = async () => { await request.promise; return { ...lesson, title: first }; };
    vi.mocked(teacherLibraryApi.createSection).mockImplementation(savedSection);
    vi.mocked(teacherLibraryApi.updateSection).mockImplementation(savedSection);
    vi.mocked(teacherLibraryApi.createLesson).mockImplementation(savedLesson);
    vi.mocked(teacherLibraryApi.updateLesson).mockImplementation(savedLesson);
    view([]);
    if (editing) {
      fireEvent.click(await screen.findByRole('button', { name: isSection ? 'Переименовать раздел «Кинематика»' : 'Переименовать занятие' }));
    } else if (isSection) {
      fireEvent.click(await screen.findByRole('button', { name: 'Добавить раздел' }));
    }
    const input = editing ? screen.getByDisplayValue(isSection ? section.title : lesson.title)
      : await screen.findByRole('textbox', { name: isSection ? 'Название раздела' : 'Название нового занятия' });
    const submit = editing ? 'Сохранить' : isSection ? 'Создать' : 'Добавить';
    fireEvent.change(input, { target: { value: first } });
    fireEvent.click(screen.getByRole('button', { name: submit }));
    await waitFor(() => expect(teacherLibraryApi[action]).toHaveBeenCalledOnce());
    fireEvent.change(input, { target: { value: next } });
    await act(async () => request.resolve());
    await waitFor(() => expect(screen.getByRole('button', { name: submit })).toBeEnabled());
    expect(screen.getByDisplayValue(next)).toBeVisible();
    expect(teacherLibraryApi[action]).toHaveBeenCalledOnce();
  },
);

it('offers a single file picker per empty material, without another keyboard stop', async () => {
  view([]);
  await screen.findByRole('button', { name: /Конспект PDF/ });
  const panel = within(screen.getByRole('complementary'));
  const rows = [
    ['Конспект PDF', 'Загрузить PDF', '.pdf'],
    ['Интерактивная лекция', 'Загрузить ZIP', '.zip'],
    ['Задачи PDF', 'Загрузить PDF', '.pdf'],
  ];
  expect(panel.getAllByRole('button', { name: /Загрузить/ })).toHaveLength(3);
  for (const [title, action, extension] of rows) {
    const input = panel.getByLabelText(title + ': выберите файл');
    expect(input).not.toBeVisible();
    expect(input.getAttribute('accept')).toContain(extension);
    const picker = vi.spyOn(input, 'click');
    fireEvent.click(panel.getByRole('button', { name: title + ' ' + action }));
    expect(picker).toHaveBeenCalledOnce();
  }
  expect(teacherLibraryApi.uploadArtifact).not.toHaveBeenCalled();
});

it('keeps one row for the latest version and distinguishes both PDFs and the lecture', async () => {
  view([file('pdf', 2, 'draft'), ...formats.map(type => file(type, 1, 'published'))]);
  await screen.findByText('pdf-2.pdf');
  const panel = within(screen.getByRole('complementary'));
  expect(panel.queryByText('pdf-1.pdf')).toBeNull();
  expect(panel.getByText('Есть изменения')).toBeVisible();
  expect(panel.queryByText('Опубликовано')).toBeNull();
  expect(panel.getByRole('button', { name: 'Открыть PDF · Конспект PDF' })).toHaveAccessibleDescription(/pdf-2.pdf · Версия 2 · черновик/);
  expect(panel.getByRole('button', { name: 'Открыть PDF · Задачи PDF' })).toHaveAccessibleDescription(/tasks_pdf-1.pdf/);
  expect(panel.getByRole('link', { name: 'Предпросмотр · Интерактивная лекция' })).toHaveAccessibleDescription(/interactive-1.zip/);
  expect(panel.queryByRole('button', { name: /Загрузить/ })).toBeNull();
  expect(panel.getAllByRole('button', { name: /Заменить/ })).toHaveLength(3);
  const pickers = panel.getAllByLabelText(/выберите файл/).map(input => vi.spyOn(input, 'click'));
  fireEvent.click(panel.getByRole('button', { name: 'Заменить · Задачи PDF' }));
  expect(pickers.map(picker => picker.mock.calls.length)).toEqual([0, 0, 1]);
});

it('keeps a single create action in a grade without sections', async () => {
  vi.mocked(teacherLibraryApi.getLibrary).mockResolvedValue({ gradeBands: [{ code: section.gradeBand, sections: [] }] });
  view([]);
  await screen.findByText('В этом классе пока нет разделов');
  expect(screen.getAllByRole('button', { name: /Добавить .*раздел/ })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Добавить раздел' }));
  expect(screen.getByRole('textbox', { name: 'Название раздела' })).toHaveFocus();
});
