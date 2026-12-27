import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { reviewerApi } from '@/lib/assessment/reviewer.api';
import { ApiError } from '@/lib/api/client';
import ReviewerAccessScreen from './ReviewerAccessScreen';

vi.mock('@/components/ContinuumHeader', () => ({ default: ({ beforeLogout }: { beforeLogout: () => Promise<boolean> }) => <button onClick={() => void beforeLogout()}>Тестовый выход</button> }));
vi.mock('@/lib/assessment/reviewer.api', () => ({ reviewerApi: { keys: vi.fn(), targets: vi.fn(), createKey: vi.fn(), revokeKey: vi.fn() } }));
const id = '00000000-0000-4000-8000-000000000001';
const pupil = '00000000-0000-4000-8000-000000000002';
const secret = 'cnt_review_test_only_secret';
const entry = { id, name: 'Мой Mac', scopes: ['read', 'draft:write', 'publish'] as const, classIds: [id], studentIds: [pupil], createdAt: '2026-10-18T00:00:00Z', expiresAt: null, lastUsedAt: null, revokedAt: null };
const targets = { classes: [{ id, title: '11А', academicYear: 2026, isArchived: false }], students: [{ id: pupil, name: 'Иванов Иван', login: 'ivanov', classId: null }, { id, name: 'Петров Пётр', login: 'petrov', classId: id }] };
afterEach(() => { cleanup(); vi.resetAllMocks(); });
function show(keys: Awaited<ReturnType<typeof reviewerApi.keys>> = []) {
  vi.mocked(reviewerApi.keys).mockResolvedValue(keys);
  vi.mocked(reviewerApi.targets).mockResolvedValue(targets);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<QueryClientProvider client={client}><ReviewerAccessScreen /></QueryClientProvider>);
  return { client, ...view };
}
async function openForm() {
  await waitFor(() => expect(screen.getByRole('button', { name: 'Подключить компьютер' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Подключить компьютер' }));
  fireEvent.change(screen.getByLabelText('Название компьютера'), { target: { value: 'Мой Mac' } });
}
it('connects classes and pupils without storing secrets in caches or browser storage', async () => {
  vi.mocked(reviewerApi.createKey).mockResolvedValue({ key: secret, entry: { ...entry, scopes: [...entry.scopes] } });
  const { client } = show(); await openForm();
  expect(screen.getByRole('heading', { name: 'Подключение агента' })).toBeInTheDocument();
  expect(screen.getByText('Ключ действует до отзыва.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Создать ключ' })).toBeDisabled();
  expect(screen.queryByText('Доступные работы')).not.toBeInTheDocument();
  expect(screen.queryByText('Права проверяющего')).not.toBeInTheDocument();
  expect(screen.queryByText('Совместная проверка')).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText(/11А · 2026/));
  fireEvent.click(screen.getByText(/Отдельные ученики/));
  fireEvent.change(screen.getByLabelText('Класс ученика'), { target: { value: 'none' } });
  fireEvent.click(screen.getByLabelText(/Иванов Иван/));
  fireEvent.change(screen.getByLabelText('Ваш пароль'), { target: { value: 'private-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Создать ключ' }));
  expect(await screen.findByLabelText('Ключ для подключения')).toHaveValue(secret);
  expect(reviewerApi.createKey).toHaveBeenCalledWith(null, { name: 'Мой Mac', password: 'private-password', classIds: [id], studentIds: [pupil] }, expect.any(AbortSignal));
  expect(screen.queryByLabelText('Ваш пароль')).not.toBeInTheDocument();
  const retained = JSON.stringify(client.getQueryCache().getAll().map((query) => query.state.data));
  expect(retained).not.toContain(secret); expect(retained).not.toContain('private-password');
  expect(client.getMutationCache().getAll()).toHaveLength(0);
  expect(JSON.stringify(localStorage)).not.toContain(secret); expect(JSON.stringify(sessionStorage)).not.toContain(secret);
  fireEvent.click(screen.getByRole('button', { name: 'Готово' }));
  expect(screen.queryByLabelText('Ключ для подключения')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Подключить компьютер' }));
  expect(screen.getByLabelText('Ваш пароль')).toHaveValue('');
});
it('preserves individual pupils across search and class selection, and permits removal', async () => {
  show(); await openForm(); fireEvent.click(screen.getByText(/Отдельные ученики/));
  fireEvent.click(screen.getByLabelText(/Петров Пётр/)); fireEvent.click(screen.getByLabelText(/11А · 2026/));
  expect(screen.getByRole('checkbox', { name: /Петров Пётр/ })).toBeChecked(); expect(screen.getByRole('checkbox', { name: /Петров Пётр/ })).toBeEnabled();
  fireEvent.change(screen.getByLabelText('Поиск ученика'), { target: { value: 'иванов' } });
  expect(screen.getByRole('button', { name: 'Убрать Петров Пётр' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Убрать Петров Пётр' }));
  expect(screen.queryByRole('button', { name: 'Убрать Петров Пётр' })).not.toBeInTheDocument();
});
it('supports a pupil without a class while hiding revoked legacy keys', async () => {
  show([{ ...entry, classIds: [], studentIds: [], scopes: [...entry.scopes], revokedAt: '2026-10-18T01:00:00Z' }]);
  await openForm(); expect(screen.getByText(/Нет подключённых компьютеров/)).toBeInTheDocument();
  expect(screen.queryByText('Прежний доступ больше не действует')).not.toBeInTheDocument();
  expect(screen.queryByText('Ключ отозван')).not.toBeInTheDocument();
  fireEvent.click(screen.getByText(/Отдельные ученики/)); fireEvent.click(screen.getByLabelText(/Иванов Иван/));
  expect(screen.getByRole('button', { name: 'Создать ключ' })).toBeEnabled();
});
it('aborts pending issuance on cancellation and never reveals a late secret', async () => {
  let resolve!: (value: Awaited<ReturnType<typeof reviewerApi.createKey>>) => void;
  vi.mocked(reviewerApi.createKey).mockImplementation(() => new Promise((done) => { resolve = done; }));
  show(); await openForm(); fireEvent.click(screen.getByLabelText(/11А · 2026/));
  fireEvent.change(screen.getByLabelText('Ваш пароль'), { target: { value: 'private-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Создать ключ' })); fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  expect(vi.mocked(reviewerApi.createKey).mock.calls[0][2].aborted).toBe(true);
  await act(async () => { resolve({ key: secret, entry: { ...entry, scopes: [...entry.scopes] } }); });
  expect(screen.queryByLabelText('Ключ для подключения')).not.toBeInTheDocument();
});
it('aborts pending issuance on unmount', async () => {
  vi.mocked(reviewerApi.createKey).mockImplementation(() => new Promise(() => {}));
  const view = show(); await openForm(); fireEvent.click(screen.getByLabelText(/11А · 2026/));
  fireEvent.change(screen.getByLabelText('Ваш пароль'), { target: { value: 'private-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Создать ключ' })); view.unmount();
  expect(vi.mocked(reviewerApi.createKey).mock.calls[0][2].aborted).toBe(true);
});
it('clears the one-time secret before signing out', async () => {
  vi.mocked(reviewerApi.createKey).mockResolvedValue({ key: secret, entry: { ...entry, scopes: [...entry.scopes] } });
  show(); await openForm(); fireEvent.click(screen.getByLabelText(/11А · 2026/));
  fireEvent.change(screen.getByLabelText('Ваш пароль'), { target: { value: 'private-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Создать ключ' }));
  expect(await screen.findByLabelText('Ключ для подключения')).toHaveValue(secret);
  fireEvent.click(screen.getByRole('button', { name: 'Тестовый выход' }));
  expect(screen.queryByLabelText('Ключ для подключения')).not.toBeInTheDocument();
});
it('clears the password after a failed request without losing chosen targets', async () => {
  vi.mocked(reviewerApi.createKey).mockRejectedValue(new ApiError(400, 'Не удалось создать ключ'));
  show(); await openForm(); fireEvent.click(screen.getByLabelText(/11А · 2026/));
  fireEvent.change(screen.getByLabelText('Ваш пароль'), { target: { value: 'private-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Создать ключ' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось создать ключ');
  expect(screen.getByLabelText('Ваш пароль')).toHaveValue('');
  expect(screen.getByLabelText(/11А · 2026/)).toBeChecked();
});

it('requires confirmation to revoke the selected key and retains errors for a safe retry', async () => {
  vi.mocked(reviewerApi.revokeKey).mockRejectedValueOnce(new ApiError(503, 'Нет соединения')).mockResolvedValue({ ok: true });
  show([{ ...entry, scopes: [...entry.scopes] }]);
  expect(await screen.findByText('Действует до отзыва')).toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Отозвать ключ «Мой Mac»' }));
  expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription(/Мой Mac.*потеряет доступ/);
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  expect(reviewerApi.revokeKey).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Отозвать ключ «Мой Mac»' }));
  fireEvent.click(screen.getByRole('button', { name: 'Отозвать ключ' }));
  await waitFor(() => expect(screen.getByRole('alertdialog')).toHaveTextContent('Нет соединения'));
  vi.mocked(reviewerApi.keys).mockResolvedValue([{ ...entry, scopes: [...entry.scopes], revokedAt: '2026-10-31T00:00:00Z' }]);
  fireEvent.click(screen.getByRole('button', { name: 'Отозвать ключ' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(await screen.findByText(/Нет подключённых компьютеров/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Отозвать ключ «Мой Mac»' })).not.toBeInTheDocument();
  expect(vi.mocked(reviewerApi.revokeKey).mock.calls.map((call) => call[1])).toEqual([id, id]);
});

function submitKey() {
  fireEvent.click(screen.getByLabelText(/11А · 2026/));
  fireEvent.change(screen.getByLabelText('Ваш пароль'), { target: { value: crypto.randomUUID() } });
  fireEvent.click(screen.getByRole('button', { name: 'Создать ключ' }));
}

it('clears only the matching secret when another session has revoked it', async () => {
  const current = { ...entry, scopes: [...entry.scopes] };
  const revoked = { ...current, revokedAt: '2026-10-31T00:00:00Z' };
  vi.mocked(reviewerApi.createKey).mockResolvedValue({ key: secret, entry: current });
  const { client } = show();
  await openForm();
  // An empty or incomplete list cannot establish revocation.
  vi.mocked(reviewerApi.keys).mockResolvedValue([{ ...revoked, id: pupil }]);
  submitKey();
  await screen.findByLabelText('Ключ для подключения');
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(Boolean(screen.queryByLabelText('Ключ для подключения'))).toBe(true);
  vi.mocked(reviewerApi.keys).mockResolvedValue([revoked]);
  fireEvent(window, new Event('visibilitychange'));
  await waitFor(() => expect(Boolean(screen.queryByLabelText('Ключ для подключения'))).toBe(false));
  expect(reviewerApi.revokeKey).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Подключить компьютер' })).toBeEnabled();
  vi.mocked(reviewerApi.keys).mockResolvedValue([]);
  await act(async () => { await client.refetchQueries(); });
  expect(Boolean(screen.queryByLabelText('Ключ для подключения'))).toBe(false);
});

it('rechecks a lost revocation and closes the dialog when the server confirms the key is revoked', async () => {
  const current = { ...entry, scopes: [...entry.scopes] };
  vi.mocked(reviewerApi.createKey).mockResolvedValue({ key: secret, entry: current });
  vi.mocked(reviewerApi.revokeKey).mockRejectedValueOnce(new TypeError('response lost'));
  const { client } = show();
  await openForm();
  vi.mocked(reviewerApi.keys).mockResolvedValue([current]);
  submitKey();
  await screen.findByLabelText('Ключ для подключения');
  await waitFor(() => expect(client.isFetching()).toBe(0));
  fireEvent.click(await screen.findByRole('button', { name: /^Отозвать/ }));
  vi.mocked(reviewerApi.keys).mockResolvedValue([{ ...current, revokedAt: '2026-10-31T00:00:00Z' }]);
  fireEvent.click(screen.getByRole('button', { name: 'Отозвать ключ' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(Boolean(screen.queryByLabelText('Ключ для подключения'))).toBe(false);
  expect(reviewerApi.revokeKey).toHaveBeenCalledOnce();
});

it('stops showing an issued secret as soon as its revocation succeeds', async () => {
  const current = { ...entry, scopes: [...entry.scopes] };
  vi.mocked(reviewerApi.createKey).mockResolvedValue({ key: secret, entry: current });
  vi.mocked(reviewerApi.revokeKey).mockRejectedValueOnce(new TypeError('response lost')).mockResolvedValue({ ok: true });
  show(); await openForm();
  vi.mocked(reviewerApi.keys).mockResolvedValue([current]);
  submitKey();
  await screen.findByLabelText('Ключ для подключения');
  fireEvent.click(await screen.findByRole('button', { name: /^Отозвать/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Отозвать ключ' }));
  await waitFor(() => expect(screen.getByRole('alertdialog')).toHaveTextContent('Повторите попытку'));
  vi.mocked(reviewerApi.keys).mockResolvedValue([{ ...current, revokedAt: '2026-10-31T00:00:00Z' }]);
  fireEvent.click(screen.getByRole('button', { name: 'Отозвать ключ' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(Boolean(screen.queryByLabelText('Ключ для подключения'))).toBe(false);
  expect(vi.mocked(reviewerApi.revokeKey).mock.calls.map(call => call[1])).toEqual([id, id]);
});

it('retains the issued secret when another key is revoked and clears it on matching revocation despite failed list reads', async () => {
  const other = { ...entry, scopes: [...entry.scopes], id: pupil, name: 'Кабинет' };
  vi.mocked(reviewerApi.createKey).mockResolvedValue({ key: secret, entry: { ...entry, scopes: [...entry.scopes] } });
  vi.mocked(reviewerApi.revokeKey).mockResolvedValue({ ok: true });
  const { client } = show([other]);
  await openForm();
  vi.mocked(reviewerApi.keys).mockRejectedValue(new TypeError('offline'));
  submitKey();
  await screen.findByLabelText('Ключ для подключения');
  await screen.findByRole('button', { name: 'Повторить' });
  expect(JSON.stringify(client.getQueryCache().getAll().map(query => query.state.data))).not.toContain(secret);
  for (const name of ['Кабинет', 'Мой Mac']) {
    const label = 'Отозвать ключ «' + name + '»';
    fireEvent.click(screen.getByRole('button', { name: label }));
    fireEvent.click(screen.getByRole('button', { name: 'Отозвать ключ' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: label })).not.toBeInTheDocument();
    expect(Boolean(screen.queryByLabelText('Ключ для подключения'))).toBe(name === 'Кабинет');
  }
  expect(screen.getByRole('button', { name: 'Подключить компьютер' })).toBeEnabled();
  expect(vi.mocked(reviewerApi.revokeKey).mock.calls.map(call => call[1])).toEqual([pupil, id]);
});

it('asks to check the refreshed list after a lost issuance response instead of silently issuing twice', async () => {
  vi.mocked(reviewerApi.createKey).mockRejectedValue(new TypeError('response lost'));
  show(); await openForm();
  vi.mocked(reviewerApi.keys).mockResolvedValue([{ ...entry, scopes: [...entry.scopes] }]);
  submitKey();
  expect(await screen.findByRole('alert')).toHaveTextContent(/проверьте список компьютеров/i);
  expect(screen.queryByRole('button', { name: 'Создать ключ' })).not.toBeInTheDocument();
  expect(screen.queryByText('response lost')).not.toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Отозвать ключ «Мой Mac»' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Обновить список компьютеров' }));
  expect(await screen.findByRole('button', { name: 'Подключить компьютер' })).toBeEnabled();
  expect(reviewerApi.createKey).toHaveBeenCalledOnce();
});

it('allows cancellation but blocks duplicate issuance until the uncertain result is checked successfully', async () => {
  let finish!: (value: Awaited<ReturnType<typeof reviewerApi.createKey>>) => void;
  vi.mocked(reviewerApi.createKey).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  show(); await openForm();
  submitKey();
  expect(screen.getByRole('button', { name: 'Создаём…' })).toBeDisabled();
  fireEvent.submit(screen.getByRole('form', { name: 'Подключение компьютера' }));
  expect(reviewerApi.createKey).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/отзовите/i);
  expect(screen.queryByRole('button', { name: 'Подключить компьютер' })).not.toBeInTheDocument();
  const refresh = screen.getByRole('button', { name: 'Обновить список компьютеров' });
  expect(refresh).toBeDisabled();
  await act(async () => { finish({ key: secret, entry: { ...entry, scopes: [...entry.scopes] } }); });
  expect(screen.queryByLabelText('Ключ для подключения')).not.toBeInTheDocument();
  await waitFor(() => expect(refresh).toBeEnabled());
  vi.mocked(reviewerApi.keys).mockRejectedValueOnce(new TypeError('offline'));
  fireEvent.click(refresh);
  await screen.findByText('Не удалось загрузить данные. Повторите попытку.');
  expect(refresh).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'Подключить компьютер' })).not.toBeInTheDocument();
  vi.mocked(reviewerApi.keys).mockResolvedValue([{ ...entry, scopes: [...entry.scopes] }]);
  fireEvent.click(refresh);
  expect(await screen.findByRole('button', { name: 'Отозвать ключ «Мой Mac»' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Подключить компьютер' })).toBeEnabled();
  expect(reviewerApi.createKey).toHaveBeenCalledOnce();
});

it('supports keyboard issuance, manual copy fallback and return to the connection button', async () => {
  const user = userEvent.setup();
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('blocked')).mockResolvedValue(undefined);
  vi.mocked(reviewerApi.createKey).mockResolvedValue({ key: secret, entry: { ...entry, scopes: [...entry.scopes] } });
  show(); await openForm();
  expect(screen.getByLabelText('Название компьютера')).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('checkbox', { name: /11А · 2026/ })).toHaveFocus();
  await user.keyboard('[Space]');
  const password = screen.getByLabelText('Ваш пароль');
  for (let step = 0; step < 8 && document.activeElement !== password; step++) await user.tab();
  expect(password).toHaveFocus();
  await user.keyboard(crypto.randomUUID() + '{Enter}');
  expect(await screen.findByLabelText('Ключ для подключения')).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('button', { name: 'Скопировать ключ' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('alert')).toHaveTextContent('скопируйте вручную');
  await user.keyboard('[Space]');
  expect(screen.getByRole('button', { name: 'Скопировано' })).toHaveFocus();
  write.mockRejectedValueOnce(new Error('blocked'));
  await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Скопировать ключ' })).toHaveFocus();
  expect(write).toHaveBeenCalledTimes(3);
  await user.tab(); await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Подключить компьютер' })).toHaveFocus();
  write.mockRestore();
});

it.each(['logout', 'unmount'])('discards an issuance response arriving after %s', async exit => {
  let finish!: (value: Awaited<ReturnType<typeof reviewerApi.createKey>>) => void;
  vi.mocked(reviewerApi.createKey).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const { client, unmount } = show();
  await openForm(); submitKey();
  if (exit === 'logout') fireEvent.click(screen.getByRole('button', { name: 'Тестовый выход' }));
  else unmount();
  expect(vi.mocked(reviewerApi.createKey).mock.calls[0][2].aborted).toBe(true);
  await act(async () => { finish({ key: secret, entry: { ...entry, scopes: [...entry.scopes] } }); });
  expect(Boolean(screen.queryByLabelText('Ключ для подключения'))).toBe(false);
  const cached = JSON.stringify(client.getQueryCache().getAll().map(query => query.state.data));
  expect(cached.includes(secret)).toBe(false);
  expect(client.getMutationCache().getAll()).toHaveLength(0);
  if (exit === 'unmount') {
    client.setDefaultOptions({ queries: { staleTime: 30_000, retry: false } });
    vi.mocked(reviewerApi.keys).mockResolvedValue([{ ...entry, scopes: [...entry.scopes] }]);
    render(<QueryClientProvider client={client}><ReviewerAccessScreen /></QueryClientProvider>);
    expect(await screen.findByRole('button', { name: 'Отозвать ключ «Мой Mac»' })).toBeEnabled();
    expect(screen.queryByLabelText('Ключ для подключения')).not.toBeInTheDocument();
    expect(reviewerApi.createKey).toHaveBeenCalledOnce();
  }
});
