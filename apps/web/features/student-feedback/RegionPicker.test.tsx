import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import RegionPicker from './RegionPicker';

afterEach(cleanup);

function picker() {
  const canvas = document.createElement('canvas');
  canvas.toDataURL = () => 'data:image/png;base64,iVBORw0KGgo=';
  const choose = vi.fn();
  render(<RegionPicker canvas={canvas} choose={choose} cancel={vi.fn()} />);
  const plane = screen.getByRole('button', { name: 'Область снимка' });
  plane.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400);
  plane.setPointerCapture = vi.fn();
  const point = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', x: number, y: number) => {
    fireEvent[type](plane, { isPrimary: true, button: 0, pointerId: 1, clientX: x, clientY: y });
  };
  return { plane, choose, point };
}

it('takes opposite corners with two taps, including a reversed selection', () => {
  const { point, choose } = picker();
  point('pointerDown', 300, 200); point('pointerUp', 300, 200);
  expect(choose).not.toHaveBeenCalled();
  point('pointerDown', 100, 100); point('pointerUp', 100, 100);
  expect(choose).toHaveBeenCalledExactlyOnceWith({ x: 0.25, y: 0.25, width: 0.5, height: 0.25 });
});

it('keeps drag selection and cancels an interrupted gesture', () => {
  const { plane, point, choose } = picker();
  point('pointerDown', 100, 100); point('pointerMove', 200, 200);
  fireEvent.pointerCancel(plane);
  point('pointerUp', 200, 200);
  expect(choose).not.toHaveBeenCalled();
  point('pointerDown', 0, 0); point('pointerMove', 200, 300); point('pointerUp', 200, 300);
  expect(choose).toHaveBeenCalledExactlyOnceWith({ x: 0, y: 0, width: 0.5, height: 0.75 });
});

it('selects a smaller area using only keyboard controls', async () => {
  const user = userEvent.setup();
  const { plane, choose } = picker();
  plane.focus();
  await user.keyboard('{Enter}{ArrowLeft}{ArrowLeft}{ArrowUp}{ArrowUp} ');
  expect(choose).toHaveBeenCalledOnce();
  const area = choose.mock.calls[0][0];
  expect(area.width).toBeGreaterThan(0);
  expect(area.height).toBeLessThan(1);
});
