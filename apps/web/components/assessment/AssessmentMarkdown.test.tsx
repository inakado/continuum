import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import AssessmentMarkdown from './AssessmentMarkdown';

afterEach(cleanup);

it('renders table alignment from Markdown inside its own keyboard-accessible scroll region', () => {
  render(<AssessmentMarkdown images={{}} text={'Условие.\n\n| Величина | Значение |\n| :--- | ---: |\n| Скорость | 100 |'} />);
  const region = screen.getByRole('region', { name: 'Таблица данных' });
  expect(region).toHaveAttribute('tabindex', '0');
  expect(within(region).getByRole('columnheader', { name: 'Величина' })).toHaveStyle({ textAlign: 'left' });
  expect(within(region).getByRole('columnheader', { name: 'Значение' })).toHaveStyle({ textAlign: 'right' });
  expect(within(region).getByRole('cell', { name: '100' })).toHaveStyle({ textAlign: 'right' });
  expect(screen.getByText('Условие.')).toBeVisible();
});

it('groups an authored physics solution and preserves the reading order of ordinary Markdown', () => {
  const text = '## Дано\n\n- 20 м\n\nНайти время.\n\n## Решение\n\nХод вычислений.\n\n## Ответ\n\n2 с.';
  const view = render(<AssessmentMarkdown reference images={{}} text={text} />);
  expect(within(screen.getByRole('region', { name: 'Дано' })).getByText('Найти время.')).toBeVisible();
  expect(within(screen.getByRole('region', { name: 'Решение' })).getByText('Ход вычислений.')).toBeVisible();
  expect(within(screen.getByRole('region', { name: 'Ответ' })).getByText('2 с.')).toBeVisible();
  view.rerender(<AssessmentMarkdown reference images={{}} text={'Пояснение.\n\n' + text} />);
  expect(screen.queryByRole('region', { name: 'Дано' })).toBeNull();
  expect(screen.getByText('Пояснение.')).toBeVisible();
  expect(screen.getByText('2 с.')).toBeVisible();
});
