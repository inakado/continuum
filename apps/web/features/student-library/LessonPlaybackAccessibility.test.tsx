import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import MechanicalMotionDemo from './MechanicalMotionDemo';
import TrajectoryDemo from './TrajectoryDemo';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each([{ Demo: MechanicalMotionDemo }, { Demo: TrajectoryDemo }])('synchronizes the announced time when reduced motion pauses $Demo.name', ({ Demo }) => {
  vi.useFakeTimers();
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', () => media);
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private readonly listener: (entries: Pick<IntersectionObserverEntry, 'isIntersecting' | 'intersectionRatio'>[]) => void) {}
    observe() { this.listener([{ isIntersecting: true, intersectionRatio: 1 }]); }
    disconnect() {}
  });
  const { container } = render(<Demo />);
  const slider = screen.getByRole('slider');
  const clock = container.querySelector('output')!;
  const initial = clock.textContent;
  fireEvent.click(screen.getByRole('button', { name: /^Запустить/ }));
  act(() => vi.advanceTimersByTime(350));
  expect(clock.textContent).not.toBe(initial);
  act(() => {
    media.matches = true;
    media.dispatchEvent(new Event('change'));
  });
  const paused = clock.textContent;
  expect(screen.getByRole('button', { name: /^Запустить/ })).toBeEnabled();
  expect(slider.getAttribute('aria-valuetext')).toContain(paused);
  act(() => vi.advanceTimersByTime(350));
  expect(clock.textContent).toBe(paused);
});
