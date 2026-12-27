import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { feedbackApi } from '@/lib/feedback/api';
import { capturePage, crop } from './capture';
import { FeedbackAction } from './FeedbackAction';
import StudentFeedback from './StudentFeedback';

vi.mock('@/lib/feedback/api', () => ({ feedbackApi: { send: vi.fn() } }));
vi.mock('./capture', () => ({ capturePage: vi.fn(), crop: vi.fn() }));
const image = 'data:image/png;base64,iVBORw0KGgo=';
const send = vi.mocked(feedbackApi.send);
const button = (name: string) => screen.getByRole('button', { name });
const comment = () => screen.getByRole('textbox', { name: 'Комментарий' });
const category = () => screen.getByRole('combobox', { name: 'Категория' });

beforeEach(() => {
  const canvas = document.createElement('canvas');
  canvas.toDataURL = () => image;
  vi.mocked(capturePage).mockResolvedValue(canvas);
  vi.mocked(crop).mockReturnValue(image);
  render(<StudentFeedback><main><h1>Давление</h1><FeedbackAction /></main></StudentFeedback>);
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

async function open() {
  fireEvent.click(button('Сообщить о проблеме'));
  fireEvent.click(await screen.findByRole('button', { name: 'Вся видимая область' }));
}
function edit(text: string, topic = 'Опечатка') {
  fireEvent.change(comment(), { target: { value: text } });
  fireEvent.change(category(), { target: { value: topic } });
}

it('retries the exact submitted screenshot, text, category, context and id only on explicit request', async () => {
  send.mockRejectedValueOnce(new TypeError('response lost')).mockResolvedValueOnce({ ok: true });
  await open();
  edit('Черновик');
  edit('  Не видно шкалу  ', 'Интерфейс');
  fireEvent.click(button('Отправить'));
  const notice = await screen.findByRole('alert');
  expect(send).toHaveBeenCalledOnce();
  const submitted = send.mock.calls[0][1];
  expect(submitted).toEqual({ id: expect.any(String), context: 'Давление', comment: 'Не видно шкалу', category: 'Интерфейс', image });
  expect(comment()).toHaveAttribute('readonly');
  expect(comment()).toHaveValue(submitted.comment);
  expect(notice).toHaveTextContent(/без изменений/);
  expect(category()).toBeDisabled();
  expect(button('Выбрать другую область')).toBeDisabled();
  fireEvent.click(button('Повторить отправку'));
  await screen.findByText('Обращение отправлено');
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1][1]).toEqual(submitted);
});

it('starts a separate report after closing a form with an unconfirmed response', async () => {
  send.mockRejectedValueOnce(new ApiError(503, 'unavailable')).mockResolvedValueOnce({ ok: true });
  await open();
  edit('Неверная единица измерения');
  fireEvent.click(button('Отправить'));
  await screen.findByRole('alert');
  fireEvent.click(button('Закрыть'));
  await open();
  expect(comment()).toHaveValue('');
  expect(category()).toHaveValue('Другое');
  edit('Нужен пример', 'Теория');
  fireEvent.click(button('Отправить'));
  await screen.findByText('Обращение отправлено');
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1][1].id).not.toBe(send.mock.calls[0][1].id);
  expect(send.mock.calls[1][1].comment).toBe('Нужен пример');
});

it('allows corrections after a validation rejection and sends the new content with a new id', async () => {
  send.mockRejectedValueOnce(new ApiError(400, 'Проверьте введённые данные.', 'VALIDATION_FAILED')).mockResolvedValueOnce({ ok: true });
  await open();
  edit('Ошибка');
  fireEvent.click(button('Отправить'));
  await screen.findByRole('alert');
  expect(comment()).toHaveValue('Ошибка');
  expect(comment()).not.toHaveAttribute('readonly');
  expect(category()).toBeEnabled();
  expect(button('Выбрать другую область')).toBeEnabled();
  edit('Не открывается график', 'Работа сайта');
  fireEvent.click(button('Отправить'));
  await screen.findByText('Обращение отправлено');
  expect(send.mock.calls[1][1].id).not.toBe(send.mock.calls[0][1].id);
  expect(send.mock.calls[1][1]).toMatchObject({ comment: 'Не открывается график', category: 'Работа сайта' });
});

it('does not unlock an uncertain first submission when a later retry is rejected', async () => {
  send.mockRejectedValueOnce(new TypeError('offline')).mockRejectedValueOnce(new ApiError(400, 'Проверьте введённые данные.'));
  await open();
  edit('Нет подписи');
  fireEvent.click(button('Отправить'));
  await screen.findByRole('alert');
  fireEvent.click(button('Повторить отправку'));
  await screen.findByRole('button', { name: 'Повторить отправку' });
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1][1]).toEqual(send.mock.calls[0][1]);
  expect(comment()).toHaveAttribute('readonly');
  expect(category()).toBeDisabled();
});

it('allows a smaller screenshot after the first request exceeds the size limit', async () => {
  send.mockRejectedValueOnce(new ApiError(413, 'Too large')).mockResolvedValueOnce({ ok: true });
  await open();
  edit('Нет рисунка');
  fireEvent.click(button('Отправить'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Выберите фрагмент поменьше');
  const replacement = 'data:image/png;base64,iVBORw0KGgoA';
  vi.mocked(crop).mockReturnValueOnce(replacement);
  fireEvent.click(button('Выбрать другую область'));
  fireEvent.click(await screen.findByRole('button', { name: 'Вся видимая область' }));
  fireEvent.click(button('Отправить'));
  await screen.findByText('Обращение отправлено');
  expect(send.mock.calls[1][1]).toMatchObject({ comment: 'Нет рисунка', image: replacement });
});

it('keeps the form open and prevents duplicate submissions while awaiting a response', async () => {
  let finish!: (value: { ok: true }) => void;
  send.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await open();
  edit('График');
  fireEvent.click(button('Отправить'));
  expect(comment()).toBeDisabled();
  expect(button('Отмена')).toBeDisabled();
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  fireEvent.submit(button('Отправляем…').closest('form')!);
  expect(send).toHaveBeenCalledOnce();
  await act(async () => finish({ ok: true }));
  expect(screen.getByText('Обращение отправлено')).toBeVisible();
});
