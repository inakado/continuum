import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import TeacherChrome from './TeacherChrome';
import { TeacherNavigationProvider } from './TeacherNavigation';
import TeacherGradeBar from './TeacherGradeBar';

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

it('moves a local indicator from the previous button and respects different widths', () => {
  const change = vi.fn();
  const grades = (active: 'grade_7' | 'grade_10_11') =>
    <TeacherGradeBar active={active} label="Классы" onChange={change}><button>Добавить раздел</button></TeacherGradeBar>;
  const cancel = vi.fn();
  const animate = vi.fn().mockReturnValue({ cancel });
  const original = HTMLElement.prototype.animate;
  HTMLElement.prototype.animate = animate;
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return this.parentElement?.textContent === '7' ? new DOMRect(20, 0, 36, 2) : new DOMRect(220, 0, 60, 2);
  });
  try {
    const view = render(grades('grade_7'));
    const nav = within(screen.getByRole('navigation', { name: 'Классы' }));
    expect(nav.getAllByRole('button')).toHaveLength(4);
    nav.getByRole('button', { current: 'page' }).click();
    expect(change).not.toHaveBeenCalled();
    nav.getByRole('button', { name: '10–11 классы' }).click();
    expect(change).toHaveBeenCalledWith('grade_10_11');
    expect(animate).not.toHaveBeenCalled();
    view.rerender(grades('grade_10_11'));
    expect(animate).toHaveBeenCalledOnce();
    expect(animate.mock.calls[0][0][0].transform).toBe('translateX(-200px) scaleX(0.6)');
    view.rerender(grades('grade_10_11'));
    expect(animate).toHaveBeenCalledOnce();
    expect(cancel).not.toHaveBeenCalled();
    view.rerender(grades('grade_7'));
    expect(cancel).toHaveBeenCalledOnce();
    expect(animate).toHaveBeenCalledTimes(2);
    expect(cancel.mock.invocationCallOrder[0]).toBeLessThan(animate.mock.invocationCallOrder[1]);
  } finally {
    HTMLElement.prototype.animate = original;
  }
});
