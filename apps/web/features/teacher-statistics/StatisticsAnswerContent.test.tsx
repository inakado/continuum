import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import StatisticsAnswerContent from './StatisticsAnswerContent';

vi.mock('./use-statistics', () => ({
  useStatisticsDetail: () => ({
    data: { item: { id: 'task', version: 1, statement: 'Найдите ускорение.', images: {}, solution: 'По второму закону Ньютона.',
      task: { id: 'task', type: 'extended', title: 'Движение', maxPoints: 3, topicPath: ['Механика'], source: { provider: 'Авторское' } } } },
  }),
}));
afterEach(cleanup);

it('shows the extended reference once inside the task preview', () => {
  render(<StatisticsAnswerContent id="work" taskId="task" />);
  const reference = screen.getByText('По второму закону Ньютона.');
  expect(reference).not.toBeVisible();
  fireEvent.click(screen.getByText('Эталонное решение'));
  expect(reference).toBeVisible();
});
