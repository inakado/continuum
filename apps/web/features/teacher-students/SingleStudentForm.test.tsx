import { CreateTeacherStudentInputSchema } from '@continuum/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import SingleStudentForm from './SingleStudentForm';

it('проверяет допустимые символы логина средствами браузера до отправки формы', () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SingleStudentForm onClose={vi.fn()} />
    </QueryClientProvider>,
  );
  const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Логин' });
  for (const login of ['user-name.11_A', 'user+name', 'имя', 'user name']) {
    fireEvent.change(field, { target: { value: login } });
    const valid = CreateTeacherStudentInputSchema.shape.login.safeParse(login).success;
    expect(field.validity.patternMismatch, login).toBe(!valid);
  }
});
