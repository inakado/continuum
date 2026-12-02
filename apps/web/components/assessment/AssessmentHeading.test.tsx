import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import AssessmentHeading from './AssessmentHeading';

afterEach(() => vi.restoreAllMocks());

it('exposes a disclosure only for clipped mobile headings and keeps the navigation focus target', async () => {
  const preference = window.matchMedia('(max-width: 800px)');
  vi.spyOn(window, 'matchMedia').mockReturnValue({ ...preference, matches: true });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return new DOMRect(0, 0, (this.dataset.title?.length ?? 0) * 10, 20);
  });
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(180);
  const headingRef = createRef<HTMLHeadingElement>();
  const title = 'Время увеличения скорости в три раза';
  const view = render(<AssessmentHeading title={title} headingRef={headingRef} />);
  const heading = screen.getByRole('heading', { name: title, level: 2 });
  expect(headingRef.current).toBe(heading);
  expect(heading).toHaveAttribute('tabindex', '-1');
  const user = userEvent.setup();
  const trigger = screen.getByRole('button', { name: 'Показать полное название' });
  await user.tab();
  await user.keyboard('{Enter}');
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await user.keyboard('{Escape}');
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await user.click(trigger);
  view.rerender(<AssessmentHeading title="Газ" headingRef={headingRef} />);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(heading).toHaveAccessibleName('Газ');
  vi.mocked(window.matchMedia).mockReturnValue({ ...preference, matches: false });
  view.rerender(<AssessmentHeading title={title} headingRef={headingRef} />);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
