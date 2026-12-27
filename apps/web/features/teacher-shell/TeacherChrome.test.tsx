import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import TeacherChrome from './TeacherChrome';
import { TeacherNavigationProvider } from './TeacherNavigation';

vi.mock('@/components/ContinuumHeader', () => ({ default: () => <header /> }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it.each([true, false])('moves the line only between sections (reduced motion %s)', (reduce) => {
  const animate = vi.fn();
  vi.stubGlobal('matchMedia', () => ({ matches: reduce }));
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 0, 110, 2));
  const chrome = (key: number, active: 'students' | 'works') =>
    <TeacherNavigationProvider><TeacherChrome key={key} active={active} /></TeacherNavigationProvider>;
  const view = render(chrome(1, 'students'));
  const link = screen.getByRole('link', { name: 'Ученики и доступы' });
  expect(link).toHaveAttribute('aria-current', 'page');
  expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  const original = HTMLElement.prototype.animate;
  HTMLElement.prototype.animate = animate;
  try {
    view.rerender(chrome(2, 'students'));
    expect(animate).not.toHaveBeenCalled();
    view.rerender(chrome(3, 'works'));
    expect(animate).toHaveBeenCalledTimes(reduce ? 0 : 1);
    expect(screen.getByRole('link', { name: 'Работы' })).toHaveAttribute('aria-current', 'page');
  } finally {
    HTMLElement.prototype.animate = original;
  }
});

it('keeps hidden navigation inert while the task occupies the bank', () => {
  const { rerender } = render(<TeacherChrome active="bank" hideSections />);
  expect(screen.queryByRole('navigation')).toBeNull();
  expect(screen.getByRole('navigation', { hidden: true })).toHaveAttribute('inert');
  rerender(<TeacherChrome active="bank" />);
  const nav = screen.getByRole('navigation', { name: 'Разделы учителя' });
  const links = within(nav).getAllByRole('link');
  expect(links).toHaveLength(5);
  for (const link of links) {
    expect(link).toHaveAccessibleName(link.textContent ?? '');
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  }
  expect(within(nav).getByRole('link', { current: 'page' })).toHaveTextContent('Банк заданий');
});
