"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from '@tanstack/react-query';
import { authQueryKeys } from '@/lib/query/keys';
import { clearAnswerDrafts } from '@/lib/assessment/answer-draft';
import Input from "@/components/ui/Input";
import IridescenceBackdrop from "./IridescenceBackdrop";
import { useAuthLogout } from "./useAuthLogout";
import { useWriteVisit } from "./useWriteVisit";
import { useTheme } from "@/components/useTheme";
import { authApi } from "@/lib/auth/client";
import { observeSessionChanges } from "@/lib/auth/session-change";
import { ApiError } from "@/lib/api/client";
import { Eye, EyeOff } from "lucide-react";
import styles from "./unified-login.module.css";

const unconfirmed = "Не удалось подтвердить выход. Аккаунт может быть ещё открыт.";

function useLoginRecovery(loading: boolean) {
  const router = useRouter();
  const logout = useAuthLogout();
  const visit = useWriteVisit("logout-confirmation");
  const [notice, setNotice] = useState<{ message: string; accountId?: string } | null>(null);
  const [checkingLogout, setCheckingLogout] = useState(false);
  const sessionRevision = useRef(0);
  const loginInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("logout") === "unconfirmed") {
      setNotice({ message: unconfirmed });
      return observeSessionChanges(() => {
        sessionRevision.current += 1;
        setNotice(current => current && { message: "Сеанс изменился в другой вкладке. Проверьте аккаунт ещё раз." });
      });
    }
    // Avoid unexpected auto-focus on touch devices.
    if (!window.matchMedia("(pointer: fine)").matches) return;
    loginInputRef.current?.focus();
  }, []);

  const retryLogout = async () => {
    if (!notice || checkingLogout || loading) return;
    const signal = visit();
    if (!signal) return setNotice({ message: unconfirmed });
    const revision = sessionRevision.current;
    setCheckingLogout(true);
    try {
      // Cookies are shared between tabs. Recheck the account on confirmation.
      const session = await authApi.getSession();
      if (revision !== sessionRevision.current) return;
      if (signal.aborted) return setNotice({ message: unconfirmed });
      if (!session) {
        setNotice(null);
        router.replace("/login");
      } else if (!notice.accountId) {
        setNotice({
          accountId: session.user.id,
          message: `Выйти из аккаунта «${session.user.login}» во всех вкладках?`,
        });
      } else if (session.user.id !== notice.accountId) {
        setNotice({ message: "В браузере уже открыт другой аккаунт. Выход отменён." });
      } else {
        setNotice(await logout(notice.accountId) ? null : { message: unconfirmed });
      }
    } catch {
      setNotice({ message: "Выход не подтверждён. Проверьте сеть и повторите выход." });
    } finally {
      setCheckingLogout(false);
    }
  };

  return { loginInputRef, notice, checkingLogout, retryLogout };
}

function useLoginForm() {
  const router = useRouter();
  const cache = useQueryClient();
  const [state, dispatch] = useReducer(
    (
      current: {
        login: string;
        password: string;
        showPassword: boolean;
        error: string | null;
        loading: boolean;
      },
      action:
        | { type: "login"; value: string }
        | { type: "password"; value: string }
        | { type: "show-password/toggle" }
        | { type: "error"; value: string | null }
        | { type: "loading"; value: boolean },
    ) => {
      switch (action.type) {
        case "login":
          return { ...current, login: action.value };
        case "password":
          return { ...current, password: action.value };
        case "show-password/toggle":
          return { ...current, showPassword: !current.showPassword };
        case "error":
          return { ...current, error: action.value };
        case "loading":
          return { ...current, loading: action.value };
        default:
          return current;
      }
    },
    {
      login: "",
      password: "",
      showPassword: false,
      error: null,
      loading: false,
    },
  );

  const recovery = useLoginRecovery(state.loading);
  const { checkingLogout } = recovery;

  const handleSubmit = async (event?: React.FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (checkingLogout || state.loading) return;
    dispatch({ type: "error", value: null });
    dispatch({ type: "loading", value: true });
    try {
      const result = await authApi.signIn(state.login, state.password);
      cache.clear();
      cache.setQueryData(authQueryKeys.session(), result);
      clearAnswerDrafts(result.user.id);
      const role = result.user?.role;
      if (role === "admin") {
        router.replace("/admin");
      } else if (role === "teacher") {
        router.replace("/teacher");
      } else if (role === "student") {
        const returnTo = new URLSearchParams(window.location.search).get('returnTo');
        router.replace(returnTo && /^\/student\/works\/[0-9a-f-]{36}$/i.test(returnTo) ? returnTo : '/student');
      } else {
        router.replace("/");
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        dispatch({ type: "error", value: "Неверный логин или пароль" });
      } else {
        dispatch({ type: "error", value: "Не удалось войти. Попробуйте ещё раз." });
      }
    } finally {
      dispatch({ type: "loading", value: false });
    }
  };

  return { ...recovery, state, dispatch, handleSubmit };
}

export default function UnifiedLoginScreen() {
  const { theme } = useTheme();
  const { loginInputRef, notice, checkingLogout, retryLogout, state, dispatch, handleSubmit } = useLoginForm();
  return (
    <div
      className={`${styles.page} ${theme === "dark" ? styles.pageDark : styles.pageLight} glass-scope`}
    >
      <IridescenceBackdrop />
      <div className={styles.scrim} aria-hidden="true" />
      <div className={styles.center}>
        <div className={styles.brand}>Континуум</div>
        {notice && (
          <div className={styles.logoutNotice}>
            <div role="alert">{notice.message}</div>
            <button
              type="button"
              className={styles.submitButton}
              disabled={checkingLogout || state.loading}
              onClick={retryLogout}
            >
              {checkingLogout ? "Проверяем…" : notice.accountId ? "Выйти из этого аккаунта" : "Повторить выход"}
            </button>
          </div>
        )}
        <form className={styles.form} onSubmit={handleSubmit}>
          <Input
            ref={loginInputRef}
            className={styles.formInput}
            placeholder="Логин"
            name="login"
            autoComplete="username"
            spellCheck={false}
            value={state.login}
            onChange={(event) => dispatch({ type: "login", value: event.target.value })}
            aria-label="Логин"
          />
          <div className={styles.inputWrap}>
            <Input
              className={styles.formInput}
              placeholder="Пароль"
              name="password"
              type={state.showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={state.password}
              onChange={(event) => dispatch({ type: "password", value: event.target.value })}
              aria-label="Пароль"
            />
            <button
              type="button"
              className={styles.revealButton}
              onClick={() => dispatch({ type: "show-password/toggle" })}
              aria-label={state.showPassword ? "Скрыть пароль" : "Показать пароль"}
              aria-pressed={state.showPassword}
            >
              {state.showPassword ? <EyeOff size={16} strokeWidth={1.6} /> : <Eye size={16} strokeWidth={1.6} />}
            </button>
          </div>
          {state.error ? (
            <div className={styles.error} role="alert">
              {state.error}
            </div>
          ) : null}
          <button
            type="submit"
            className={styles.submitButton}
            disabled={state.loading || checkingLogout || !state.login || !state.password}
          >
            {state.loading ? "Вход…" : "Войти"}
          </button>
        </form>
      </div>
    </div>
  );
}
