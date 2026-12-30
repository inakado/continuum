import { fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { InteractiveLessonManifest } from '@continuum/shared';
import InteractiveLessonNavigation from './InteractiveLessonNavigation';

const manifest: InteractiveLessonManifest = { schemaVersion: 1, lessonId: 'kin-01', title: 'Кинематика', entrypoint: 'lesson.html', contentSha256: 'a'.repeat(64), sections: [{ id: 'intro', title: 'Начало' }], questions: [] };
afterEach(() => vi.restoreAllMocks());

it('closes the menu when focus enters the lesson iframe, without intercepting ordinary host focus', async () => {
  const { container } = render(<><InteractiveLessonNavigation manifest={manifest} active="intro" onNavigate={vi.fn()} disabled={false} /><iframe title="Lesson" /></>);
  const menu = container.querySelector<HTMLDivElement>('[popover]')!;
  const hidePopover = vi.fn();
  Object.defineProperty(menu, 'hidePopover', { value: hidePopover });
  vi.spyOn(menu, 'matches').mockReturnValue(true);
  const trigger = container.querySelector<HTMLButtonElement>('[aria-label="Разделы занятия"]')!;
  trigger.focus();
  fireEvent.blur(window);
  await new Promise(resolve => setTimeout(resolve, 5));
  expect(hidePopover).not.toHaveBeenCalled();

  container.querySelector<HTMLIFrameElement>('iframe')!.focus();
  fireEvent.blur(window);
  await waitFor(() => expect(hidePopover).toHaveBeenCalledOnce());
});
