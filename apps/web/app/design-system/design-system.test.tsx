import { readFileSync } from 'node:fs';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import DesignSystem from './DesignSystem';
import DesignSystemPage from './page';
import * as settings from './settings';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

test('production исключает витрину', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  await expect(DesignSystemPage()).rejects.toThrow(/404/);
});

test('витрина использует параметры приложения и сохраняет доступный размер кнопки', () => {
  const css = readFileSync('components/ui/catalog-tokens.css', 'utf8');
  const tokens = new Map([...css.matchAll(/--catalog-([\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2]]));
  for (const [key] of settings.parameters) expect(tokens.has(key), key).toBe(true);
  const hit = parseFloat(tokens.get('hit-size')!);
  expect(hit).toBeGreaterThanOrEqual(44);
  expect(parseFloat(tokens.get('compact-height')!)).toBeLessThanOrEqual(hit);
  for (const [name] of settings.colours) {
    const ratio = settings.contrast(tokens.get(name)!, tokens.get('paper')!);
    expect(ratio, name).toBeGreaterThanOrEqual(name === 'action-border' ? 3 : 4.5);
  }
});

test('правка изолирована, сравнивается с оригиналом и сбрасывается', () => {
  vi.spyOn(settings, 'readValues').mockReturnValue({ accent: '#445f92', 'compact-height': '32px' });
  render(<DesignSystem />);
  fireEvent.change(screen.getByRole('slider', { name: 'Высота компактной кнопки' }), { target: { value: '35' } });
  const sample = screen.getByRole('button', { name: 'Опубликовать' }).closest<HTMLElement>('[style*="--catalog-compact-height"]')!;
  expect(sample.style.getPropertyValue('--catalog-compact-height')).toBe('35px');
  expect(document.documentElement.style.getPropertyValue('--catalog-compact-height')).toBe('');
  expect(screen.getByLabelText('Изменения CSS')).toHaveValue(':root {\n  --catalog-compact-height: 35px;\n}');
  fireEvent.click(screen.getByLabelText('Исходный вид'));
  expect(sample.style.getPropertyValue('--catalog-compact-height')).toBe('');
  fireEvent.click(screen.getByText('Сбросить'));
  expect(screen.getByText('Скопировать изменения')).toBeDisabled();
});

test('доступность публикации и её результат видны без наведения', () => {
  render(<DesignSystem />);
  const state = screen.getByLabelText('Состояние занятия');
  const publish = () => screen.getByRole('button', { name: 'Опубликовать' });
  fireEvent.change(state, { target: { value: 'blocked' } });
  expect(publish()).toBeDisabled();
  expect(publish()).toHaveAccessibleDescription('Сначала опубликуйте раздел');
  fireEvent.change(state, { target: { value: 'changed' } });
  fireEvent.click(publish());
  expect(state).toHaveValue('published');
  expect(screen.queryByRole('button', { name: 'Опубликовать' })).toBeNull();
  fireEvent.click(screen.getByLabelText('Заменить · Конспект PDF'));
  expect(publish()).toBeEnabled();
});
