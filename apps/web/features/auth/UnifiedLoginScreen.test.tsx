import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import { authApi } from "@/lib/auth/client";
import * as sessionChanges from "@/lib/auth/session-change";
import UnifiedLoginScreen from "./UnifiedLoginScreen";
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authQueryKeys } from "@/lib/query/keys";
import { useAuthLogout } from "./useAuthLogout";

function showLogin(client = new QueryClient()) { return render(<QueryClientProvider client={client}><UnifiedLoginScreen /></QueryClientProvider>); }

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(),
}));

vi.mock("@/lib/auth/client", () => ({
  authApi: {
    signIn: vi.fn(),
    getSession: vi.fn(),
    signOut: vi.fn(),
  },
}));

vi.mock("@/components/useTheme", () => ({
  useTheme: () => ({
    theme: "light",
    toggle: vi.fn(),
  }),
}));

vi.mock("./IridescenceBackdrop", () => ({
  default: () => null,
}));

describe("UnifiedLoginScreen", () => {
  const replaceMock = vi.fn();

  beforeEach(() => {
    window.history.replaceState({}, '', '/login');
    replaceMock.mockReset();
    vi.mocked(useRouter).mockReturnValue({ replace: replaceMock } as never);
    vi.mocked(authApi.signIn).mockReset();
    vi.mocked(authApi.getSession).mockReset();
    vi.mocked(authApi.signOut).mockReset();
  });

  const account = { user: { id: 'first', role: 'student' as const, name: 'Ученик', login: 'student1' } };
  const other = { user: { ...account.user, id: 'second', login: 'student2' } };

  async function failLogout() {
    const cache = new QueryClient();
    cache.setQueryData(authQueryKeys.session(), account);
    vi.mocked(authApi.signOut).mockRejectedValueOnce(new Error('offline'));
    const hook = renderHook(() => useAuthLogout(), {
      wrapper: ({ children }) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>,
    });
    await act(() => hook.result.current(account.user.id));
    expect(authApi.signOut).toHaveBeenCalledWith(account.user.id);
    hook.unmount();
    expect(cache.getQueryCache().getAll()).toHaveLength(0);
    expect(replaceMock).toHaveBeenCalledWith('/login?logout=unconfirmed');
    window.history.replaceState({}, '', replaceMock.mock.calls[0][0]);
    replaceMock.mockClear();
    vi.mocked(authApi.signOut).mockClear();
    showLogin(cache);
  }

  it('retries only on request and keeps the warning when another attempt fails', async () => {
    await failLogout();
    expect(screen.getByRole('alert')).toHaveTextContent(/не удалось подтвердить выход/i);
    expect(authApi.getSession).not.toHaveBeenCalled();
    expect(authApi.signOut).not.toHaveBeenCalled();
    vi.mocked(authApi.getSession).mockResolvedValue(account);
    vi.mocked(authApi.signOut).mockRejectedValueOnce(new Error('private detail'));
    await userEvent.click(screen.getByRole('button', { name: 'Повторить выход' }));
    expect(screen.getByRole('alert')).toHaveTextContent('student1');
    expect(authApi.signOut).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Выйти из этого аккаунта' }));
    expect(screen.getByRole('alert')).not.toHaveTextContent('private detail');
    expect(replaceMock).not.toHaveBeenCalledWith('/login');
    await userEvent.click(screen.getByRole('button', { name: 'Повторить выход' }));
    await userEvent.click(screen.getByRole('button', { name: 'Выйти из этого аккаунта' }));
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/login'));
    expect(authApi.signOut).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the warning on failure to check the current account', async () => {
    await failLogout();
    vi.mocked(authApi.getSession).mockRejectedValue(new Error('private detail'));
    await userEvent.click(screen.getByRole('button', { name: 'Повторить выход' }));
    expect(screen.getByRole('alert')).not.toHaveTextContent('private detail');
    expect(screen.getByRole('button', { name: 'Повторить выход' })).toBeEnabled();
    expect(authApi.signOut).not.toHaveBeenCalled();
  });

  it('never signs out from a URL alone and verifies the account again after confirmation', async () => {
    window.history.replaceState({}, '', '/login?logout=unconfirmed');
    showLogin();
    expect(authApi.getSession).not.toHaveBeenCalled();
    expect(authApi.signOut).not.toHaveBeenCalled();
    vi.mocked(authApi.getSession).mockResolvedValueOnce(account).mockResolvedValueOnce(other);
    await userEvent.click(screen.getByRole('button', { name: 'Повторить выход' }));
    expect(screen.getByRole('alert')).toHaveTextContent('student1');
    expect(authApi.signOut).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Выйти из этого аккаунта' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/другой аккаунт/i);
    expect(authApi.signOut).not.toHaveBeenCalled();
  });

  it.each(['before', 'during'])('invalidates the displayed confirmation on a session change %s the final check', async timing => {
    let changed = () => {};
    const observe = vi.spyOn(sessionChanges, 'observeSessionChanges').mockImplementation(onChange => {
      changed = onChange;
      return () => { changed = () => {}; };
    });
    try {
      await failLogout();
      const pending = Promise.withResolvers<typeof account>();
      vi.mocked(authApi.getSession).mockResolvedValueOnce(account).mockReturnValueOnce(pending.promise);
      await userEvent.click(screen.getByRole('button', { name: 'Повторить выход' }));
      const confirm = screen.getByRole('button', { name: 'Выйти из этого аккаунта' });
      if (timing === 'during') await userEvent.click(confirm);
      act(() => changed());
      await act(async () => pending.resolve(account));
      expect(authApi.signOut).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).not.toHaveTextContent('student1');
      expect(screen.getByRole('button', { name: 'Повторить выход' })).toBeEnabled();
      expect(replaceMock).not.toHaveBeenCalled();
    } finally {
      observe.mockRestore();
    }
  });

  it.each(['current', 'none'])('does not end a session or redirect after leaving a delayed account check (%s)', async outcome => {
    window.history.replaceState({}, '', '/login?logout=unconfirmed');
    const pending = Promise.withResolvers<typeof account | null>();
    vi.mocked(authApi.getSession).mockResolvedValueOnce(account).mockReturnValueOnce(pending.promise);
    const view = showLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Повторить выход' }));
    await userEvent.click(screen.getByRole('button', { name: 'Выйти из этого аккаунта' }));
    expect(authApi.getSession).toHaveBeenCalledTimes(2);
    view.unmount();
    await act(async () => pending.resolve(outcome === 'current' ? account : null));
    expect(authApi.signOut).not.toHaveBeenCalled();
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it('locks retry while checking and completes without POST when there is no active session', async () => {
    await failLogout();
    const pending = Promise.withResolvers<null>();
    vi.mocked(authApi.getSession).mockReturnValueOnce(pending.promise);
    const retry = screen.getByRole('button', { name: 'Повторить выход' });
    await userEvent.click(retry);
    expect(retry).toBeDisabled();
    await userEvent.click(retry);
    expect(authApi.getSession).toHaveBeenCalledOnce();
    await act(async () => { pending.resolve(null); });
    expect(replaceMock).toHaveBeenCalledWith('/login');
    expect(authApi.signOut).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("redirects teacher to /teacher after successful login", async () => {
    vi.mocked(authApi.signIn).mockResolvedValueOnce({
      user: { role: "teacher" },
    } as never);

    showLogin();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Логин"), "teacher1");
    await user.type(screen.getByLabelText("Пароль"), "Pass123!");
    await user.click(screen.getByRole("button", { name: "Войти" }));

    await waitFor(() => {
      expect(authApi.signIn).toHaveBeenCalledWith("teacher1", "Pass123!");
    });
    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/teacher");
    });
  });

  it("redirects student to /student after successful login", async () => {
    vi.mocked(authApi.signIn).mockResolvedValueOnce({
      user: { role: "student" },
    } as never);

    showLogin();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Логин"), "student1");
    await user.type(screen.getByLabelText("Пароль"), "Pass123!");
    await user.click(screen.getByRole("button", { name: "Войти" }));

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/student");
    });
  });

  it("shows auth error message on 401 response", async () => {
    vi.mocked(authApi.signIn).mockRejectedValueOnce(
      new ApiError(401, "Unauthorized"),
    );

    showLogin();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Логин"), "bad-user");
    await user.type(screen.getByLabelText("Пароль"), "bad-pass");
    await user.click(screen.getByRole("button", { name: "Войти" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Неверный логин или пароль",
    );
  });

  it.each([
    ['/student/works/00000000-0000-4000-8000-000000000001', '/student/works/00000000-0000-4000-8000-000000000001'],
    ['https://example.org/steal', '/student'],
  ])('limits returnTo %s to an internal work and replaces the previous account cache', async (returnTo, expected) => {
    window.history.replaceState({}, '', `/login?returnTo=${encodeURIComponent(returnTo)}`);
    const cache = new QueryClient();
    cache.setQueryData(['private'], { oldAccount: true });
    vi.mocked(authApi.signIn).mockResolvedValue({ user: { id: 'new', role: 'student', login: 'student1', name: 'Иван' } });
    render(<QueryClientProvider client={cache}><UnifiedLoginScreen /></QueryClientProvider>);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Логин'), 'student1');
    await user.type(screen.getByLabelText('Пароль'), 'password');
    await user.click(screen.getByRole('button', { name: 'Войти' }));
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith(expected));
    expect(cache.getQueryData(['private'])).toBeUndefined();
  });

  it("не показывает внутреннее сообщение сервера", async () => {
    vi.mocked(authApi.signIn).mockRejectedValueOnce(
      new ApiError(500, "Authentication request failed"),
    );

    showLogin();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Логин"), "teacher1");
    await user.type(screen.getByLabelText("Пароль"), "Pass123!");
    await user.click(screen.getByRole("button", { name: "Войти" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Не удалось войти. Попробуйте ещё раз.",
    );
    expect(screen.queryByText("Authentication request failed")).not.toBeInTheDocument();
  });
});
