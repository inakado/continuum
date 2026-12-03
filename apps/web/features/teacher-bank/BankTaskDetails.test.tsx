import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import BankTaskDetails from './BankTaskDetails';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('names the answer by its actual content and omits it when the task has no answer key', () => {
  const view = render(<BankTaskDetails answer={<p>42</p>} metadata={<p>Источник</p>} answerLabel="Ответ и решение" />);
  expect(screen.getByRole('button', { name: 'Ответ и решение' })).toBeVisible();
  view.rerender(<BankTaskDetails answer={null} metadata={<p>Источник</p>} answerLabel="Ответ" />);
  expect(screen.queryByRole('button', { name: /Ответ/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Метаданные' })).toBeVisible();
});

it('opens in place and keeps the closed panel inert for the exit transition', async () => {
  const user = userEvent.setup();
  render(<BankTaskDetails answer={<p>42</p>} metadata={<p>Источник</p>} answerLabel="Ответ" />);
  const section = screen.getByRole('region', { name: 'Ответ и информация о задаче' });
  section.scrollIntoView = vi.fn();
  const trigger = screen.getByRole('button', { name: 'Метаданные' });
  expect(screen.queryByText('Источник')).not.toBeInTheDocument();
  await user.click(trigger);
  const panel = screen.getByRole('region', { name: 'Метаданные' });
  expect(panel).toHaveTextContent('Источник');
  await user.keyboard('{Enter}');
  expect(panel).toHaveAttribute('inert');
  expect(panel).toHaveAttribute('aria-hidden', 'true');
  expect(trigger).toHaveFocus();
  expect(section.scrollIntoView).not.toHaveBeenCalled();
});

it.each([
  { controlsBottom: 500, contentHeight: 400, expected: 0 },
  { controlsBottom: 793, contentHeight: 400, expected: 124 },
  { controlsBottom: 793, contentHeight: 48, expected: 28 },
])('reveals only the clipped beginning inside the reader ($controlsBottom, $contentHeight)', async ({ controlsBottom, contentHeight, expected }) => {
  const user = userEvent.setup();
  const { container } = render(<div data-bank-reader><BankTaskDetails answer={<p>42</p>} metadata={<p>Источник</p>} answerLabel="Ответ" /></div>);
  const reader = container.firstElementChild as HTMLElement;
  const trigger = screen.getByRole('button', { name: 'Метаданные' });
  const controls = trigger.parentElement;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const bottom = this === reader ? 813 : this === controls ? controlsBottom - reader.scrollTop : contentHeight;
    return new DOMRect(0, 0, 320, bottom);
  });
  await user.click(trigger);
  expect(reader.scrollTop).toBe(expected);
  expect(trigger).toHaveFocus();
});

it('returns to the metadata trigger after closing at the bottom', async () => {
  const user = userEvent.setup();
  render(<div data-bank-reader><BankTaskDetails answer={null} metadata={<p>Источник</p>} answerLabel="Ответ" /></div>);
  const trigger = screen.getByRole('button', { name: 'Метаданные' });
  await user.click(trigger);
  await user.click(screen.getByRole('button', { name: 'Свернуть метаданные' }));
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(trigger).toHaveFocus();
});
