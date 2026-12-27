import { createRef, useState, type RefObject } from 'react';
import userEvent from '@testing-library/user-event';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AssessmentTaskView } from '@continuum/shared';
import { assignmentQueryKeys, statisticsQueryKeys, teacherBankQueryKeys, teacherWorkQueryKeys } from '@/lib/query/keys';
import { teacherBankApi } from './teacher-bank.api';
import BankTaskCorrection from './BankTaskCorrection';
import BankTaskActions from './BankTaskActions';

vi.mock('./teacher-bank.api', () => ({ teacherBankApi: { preview: vi.fn(), previewTask: vi.fn(), correct: vi.fn(), correctionPreview: vi.fn(), discard: vi.fn(), exportTask: vi.fn() } }));
const task: AssessmentTaskView = { id: '00000000-0000-4000-8000-000000000001', version: 1, statement: 'Старое условие', solution: null, images: {},
  task: { id: 'source-1', title: 'Координата', gradeBand: 'grade_10_11', topicPath: ['Механика'], type: 'short_number', source: { provider: 'Автор' }, maxPoints: 1, grading: { answer: '-12', absoluteTolerance: 0 } } };
const preview = { id: '00000000-0000-4000-8000-000000000002', title: 'Исправление', expiresAt: '2026-10-29T00:00:00Z', issues: [], items: [{ stableId: 'source-1', title: 'Координата', source: { provider: 'Автор' }, status: 'changed' as const, version: 2 }] };
const result = { added: 0, updated: 1, unchanged: 0, taskIds: [task.id], correction: { taskId: task.id, sourceVersion: 1 } };
beforeEach(() => {
  vi.resetAllMocks(); vi.mocked(teacherBankApi.preview).mockResolvedValue(preview);
  vi.mocked(teacherBankApi.previewTask).mockResolvedValue({ ...task, statement: 'Исправленное условие' });
  vi.mocked(teacherBankApi.correct).mockResolvedValue(result);
  vi.mocked(teacherBankApi.correctionPreview).mockResolvedValue({ gradingChanged: false, hash: 'a'.repeat(64), workCount: 0, completedCount: 0, changes: [] });
});
afterEach(cleanup);
it('returns keyboard focus to the bank menu after dismissing the correction', async () => {
  function Harness() {
    const [selection, setSelection] = useState<{ task: AssessmentTaskView; trigger: RefObject<HTMLButtonElement | null> } | null>(null);
    return <><BankTaskActions task={{ ...task, lifecycleRevision: 1 }} query="" onDeleted={vi.fn()} onCorrect={(task, trigger) => setSelection({ task, trigger })} />
      {selection && <BankTaskCorrection {...selection} onClose={() => setSelection(null)} />}</>;
  }
  render(<QueryClientProvider client={new QueryClient()}><Harness /></QueryClientProvider>);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Действия с заданием' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Исправить задачу' }));
  await screen.findByRole('dialog');
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Действия с заданием' })).toHaveFocus());
});
function setup(currentTask = task, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  const close = vi.fn();
  render(<QueryClientProvider client={client}><BankTaskCorrection task={currentTask} onClose={close} trigger={createRef()} /></QueryClientProvider>);
  return close;
}
async function upload() {
  fireEvent.change(screen.getByLabelText('Выбрать ZIP'), { target: { files: [new File(['zip'], 'fix.zip', { type: 'application/zip' })] } });
  await screen.findByText('Исправленное условие');
  await waitFor(() => expect(screen.getByRole('checkbox')).toBeEnabled());
}
it('previews, requires unchanged meaning, applies once and closes after cleanup', async () => {
  const close = setup();
  expect(screen.queryByRole('button', { name: 'Сохранить в банке и работах' })).not.toBeInTheDocument();
  await upload();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByText('Источник и сведения')).not.toBeInTheDocument();
  expect(screen.queryByText('Ответ и проверка')).not.toBeInTheDocument();
  const button = screen.getByRole('button', { name: 'Сохранить в банке и работах' });
  expect(button).toBeDisabled(); expect(teacherBankApi.correct).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('checkbox')); fireEvent.click(button); fireEvent.click(button);
  await screen.findByRole('heading', { name: 'Задача исправлена' });
  expect(teacherBankApi.correct).toHaveBeenCalledExactlyOnceWith(null, task.id, { importId: preview.id, expectedVersion: 1 });
  const done = screen.getByRole('button', { name: 'Готово' });
  expect(done).toHaveFocus();
  fireEvent.click(done);
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(teacherBankApi.discard).toHaveBeenCalledWith(null, preview.id);
});
it.each(['confirmed', 'lost'])('refreshes saved work and report data without requesting the consumed correction preview again (%s)', async (outcome) => {
  const client = new QueryClient();
  const affected = [teacherBankQueryKeys.list({}), teacherBankQueryKeys.task(task.id), teacherWorkQueryKeys.preview('work')];
  const reports = [assignmentQueryKeys.report('version'), statisticsQueryKeys.report('version'),
    statisticsQueryKeys.detail('version', 'task', 'recipient'), assignmentQueryKeys.list()];
  for (const key of [...affected, ...reports]) client.setQueryData(key, { previous: true });
  if (outcome === 'lost') vi.mocked(teacherBankApi.correct).mockRejectedValueOnce(new TypeError('response lost'));
  const close = setup(task, client);
  await upload();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить в банке и работах' }));
  if (outcome === 'lost') {
    await screen.findByRole('button', { name: 'Повторить сохранение' });
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
  } else await screen.findByRole('heading', { name: 'Задача исправлена' });
  expect(teacherBankApi.correct).toHaveBeenCalledOnce();
  expect.soft(teacherBankApi.previewTask).toHaveBeenCalledOnce();
  expect.soft(teacherBankApi.correctionPreview).toHaveBeenCalledOnce();
  for (const key of affected) expect.soft(client.getQueryState(key)?.isInvalidated, key.join('/')).toBe(true);
  for (const key of reports) expect.soft(client.getQueryData(key), key.join('/')).toBeUndefined();
});

it('rejects a ZIP containing several tasks without applying it', async () => {
  vi.mocked(teacherBankApi.preview).mockResolvedValue({ ...preview, items: [...preview.items, { ...preview.items[0], stableId: 'other' }] });
  setup(); fireEvent.change(screen.getByLabelText('Выбрать ZIP'), { target: { files: [new File(['zip'], 'fix.zip')] } });
  expect(await screen.findByRole('alert')).toHaveTextContent('только задача source-1');
  expect(screen.queryByRole('button', { name: 'Сохранить в банке и работах' })).not.toBeInTheDocument();
  expect(teacherBankApi.correct).not.toHaveBeenCalled();
});
it('retries exactly the same correction after a timeout', async () => {
  vi.mocked(teacherBankApi.correct).mockRejectedValueOnce(new Error('Соединение прервано')).mockResolvedValueOnce(result);
  setup(); await upload(); fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить в банке и работах' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Повторить сохранение' }));
  await screen.findByRole('heading', { name: 'Задача исправлена' });
  expect(vi.mocked(teacherBankApi.correct).mock.calls[1]).toEqual(vi.mocked(teacherBankApi.correct).mock.calls[0]);
});
it('downloads one task and cancels without applying', async () => {
  const close = setup(); fireEvent.click(screen.getByRole('button', { name: 'Скачать эту задачу' }));
  await waitFor(() => expect(teacherBankApi.exportTask).toHaveBeenCalledExactlyOnceWith(task.id));
  await upload(); fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  await waitFor(() => expect(close).toHaveBeenCalledOnce()); expect(teacherBankApi.correct).not.toHaveBeenCalled();
});
it('shows grading impact, requires review and sends its exact confirmation hash', async () => {
  const impact = { gradingChanged: true, hash: 'b'.repeat(64), workCount: 2, completedCount: 3, changes: [{ recipientId: task.id, name: 'Ученик', workTitle: 'Кинематика', before: 0, after: 1, taskBefore: 0, taskAfter: 1 }] };
  vi.mocked(teacherBankApi.correctionPreview).mockResolvedValue(impact);
  setup(); await upload();
  expect(screen.getByRole('region', { name: 'Предварительный пересчёт' })).toHaveTextContent('За задачу: 0 → 1. Итог: 0 → 1.');
  const save = screen.getByRole('button', { name: 'Сохранить и перепроверить' });
  expect(save).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Проверил исправление и изменения баллов' }));
  fireEvent.click(save);
  await screen.findByRole('heading', { name: 'Задача исправлена' });
  expect(teacherBankApi.correct).toHaveBeenCalledExactlyOnceWith(null, task.id, { importId: preview.id, expectedVersion: 1, expectedImpactHash: impact.hash });
});
it('requires another review after a stale impact conflict', async () => {
  const { ApiError } = await import('@/lib/api/client');
  const impact = { gradingChanged: true, hash: 'b'.repeat(64), workCount: 1, completedCount: 0, changes: [] };
  vi.mocked(teacherBankApi.correctionPreview).mockResolvedValueOnce(impact).mockResolvedValue({ ...impact, hash: 'c'.repeat(64), completedCount: 1 });
  vi.mocked(teacherBankApi.correct).mockRejectedValueOnce(new ApiError(409, 'Результаты изменились после предпросмотра')).mockResolvedValueOnce(result);
  setup(); await upload(); fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить и перепроверить' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Обновить пересчёт' }));
  await waitFor(() => expect(screen.getByRole('checkbox')).toBeEnabled());
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  expect(screen.getByRole('button', { name: 'Сохранить и перепроверить' })).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox')); fireEvent.click(screen.getByRole('button', { name: 'Сохранить и перепроверить' }));
  await screen.findByRole('heading', { name: 'Задача исправлена' });
  expect(vi.mocked(teacherBankApi.correct).mock.calls[1][2].expectedImpactHash).toBe('c'.repeat(64));
});

it('lets the teacher read the previous and incoming extended reference before confirming', async () => {
  const extended: AssessmentTaskView = { ...task, task: { ...task.task, type: 'extended' }, solution: 'Прежний эталон' };
  vi.mocked(teacherBankApi.previewTask).mockResolvedValue({ ...extended, statement: 'Исправленное условие', solution: 'Новый эталон' });
  setup(extended);
  await upload();
  const toggles = screen.getAllByText('Эталонное решение');
  expect(toggles).toHaveLength(2);
  for (const toggle of toggles) fireEvent.click(toggle);
  expect(screen.getByText('Прежний эталон')).toBeVisible();
  expect(screen.getByText('Новый эталон')).toBeVisible();
  expect(teacherBankApi.correct).not.toHaveBeenCalled();
});
