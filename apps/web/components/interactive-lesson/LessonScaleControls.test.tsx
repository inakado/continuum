import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { InteractiveLessonScale } from './LessonScaleControls';

afterEach(() => vi.restoreAllMocks());

it('shows the actual mobile scale and increases from it without overwriting the preferred desktop scale', () => {
  let mobile = true;
  const media = Object.defineProperty(new EventTarget(), 'matches', { get: () => mobile }) as MediaQueryList;
  vi.spyOn(window, 'matchMedia').mockImplementation(() => media);
  const onScale = vi.fn();
  const { container } = render(<InteractiveLessonScale scale={80} onScale={onScale} disabled={false} />);
  const decrease = container.querySelector<HTMLButtonElement>('[aria-label="Уменьшить масштаб текста"]')!;
  const increase = container.querySelector<HTMLButtonElement>('[aria-label="Увеличить масштаб текста"]')!;
  const reset = container.querySelector<HTMLButtonElement>('[aria-label*="Сбросить масштаб текста"]')!;
  expect(reset).toHaveAccessibleName('90% — Сбросить масштаб текста');
  expect(reset).toHaveTextContent('90%');
  expect(decrease).toBeDisabled();
  expect(onScale).not.toHaveBeenCalled();
  fireEvent.click(increase);
  expect(onScale).toHaveBeenCalledWith(100);
  onScale.mockClear();

  mobile = false;
  act(() => media.dispatchEvent(new Event('change')));
  expect(reset).toHaveTextContent('80%');
  expect(decrease).toBeDisabled();
  expect(onScale).not.toHaveBeenCalled();
  fireEvent.click(increase);
  expect(onScale).toHaveBeenCalledWith(90);
});
