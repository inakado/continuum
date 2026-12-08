import { act, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AutosaveLabel from './AutosaveLabel';

afterEach(() => vi.useRealTimers());

it('hides a stale acknowledgement during editing and skips the pending label for fast saves', () => {
  vi.useFakeTimers();
  const view = render(<AutosaveLabel dirty={false} saving={false} />);
  expect(view.container).toHaveTextContent('Сохранено');
  view.rerender(<AutosaveLabel dirty saving={false} />);
  act(() => vi.advanceTimersByTime(1000));
  expect(view.container).toBeEmptyDOMElement();
  view.rerender(<AutosaveLabel dirty saving />);
  act(() => vi.advanceTimersByTime(499));
  expect(view.container).toBeEmptyDOMElement();
  view.rerender(<AutosaveLabel dirty={false} saving={false} />);
  act(() => vi.advanceTimersByTime(500));
  expect(view.container).toHaveTextContent('Сохранено');
});

it('shows a slow save and restarts the delay for the next request', () => {
  vi.useFakeTimers();
  const view = render(<AutosaveLabel dirty saving />);
  act(() => vi.advanceTimersByTime(500));
  expect(view.container).toHaveTextContent('Сохраняем…');
  view.rerender(<AutosaveLabel dirty={false} saving={false} />);
  expect(view.container).toHaveTextContent('Сохранено');
  view.rerender(<AutosaveLabel dirty saving />);
  expect(view.container).toBeEmptyDOMElement();
});
