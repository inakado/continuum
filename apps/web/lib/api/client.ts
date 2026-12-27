import type { ZodTypeAny } from "zod";
import { EXPECTED_USER_HEADER, SESSION_USER_CHANGED } from "@continuum/shared";
import type { WriteOwner } from "./write-owner";

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type RequestOptions = { signal?: AbortSignal } & (
  | { method?: "GET"; owner?: WriteOwner; body?: never; contentType?: never }
  | { method: "POST" | "PUT" | "PATCH" | "DELETE"; owner: WriteOwner; body?: unknown; contentType?: string }
);

const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:3000";

const parseJsonSafe = (text: string) => {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
};

const buildApiError = (res: Response, data: unknown) => {
  let code: string | undefined;
  let message: string | undefined;

  if (typeof data === "object" && data) {
    const asRecord = data as Record<string, unknown>;
    if (typeof asRecord.code === "string") {
      code = asRecord.code;
    }

    const rawMessage = asRecord.message;
    if (typeof rawMessage === "string") {
      message = rawMessage;
    } else if (Array.isArray(rawMessage)) {
      const first = rawMessage.find((item) => typeof item === "string");
      if (typeof first === "string") {
        message = first;
      }
    } else if (rawMessage && typeof rawMessage === "object") {
      const nested = rawMessage as Record<string, unknown>;
      if (typeof nested.message === "string") {
        message = nested.message;
      }
      if (!code && typeof nested.code === "string") {
        code = nested.code;
      }
    }
  }

  return new ApiError(res.status, message || "Не удалось выполнить запрос.", code);
};

const requestRaw = async (path: string, options: RequestOptions = {}) => {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (options.method && options.method !== "GET" && !options.owner) {
    throw new ApiError(401, "Проверьте вход и повторите действие.", "REQUEST_NOT_SENT");
  }
  if (options.owner) headers[EXPECTED_USER_HEADER] = options.owner.userId;

  const init: RequestInit = {
    signal: options.signal,
    method: options.method ?? "GET",
    headers,
    cache: "no-store",
    credentials: "include",
  };

  if (options.body !== undefined) {
    if (options.body instanceof Blob) {
      headers["Content-Type"] = options.contentType ?? options.body.type;
      init.body = options.body;
    } else {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(options.body);
    }
  }

  const res = await fetch(`${baseUrl}${path}`, init);
  const text = await res.text();
  const data = parseJsonSafe(text);
  return { res, data };
};

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { res, data } = await requestRaw(path, options);
  if (!res.ok) {
    const error = buildApiError(res, data);
    if (error.status === 412 && error.code === SESSION_USER_CHANGED && options.owner) {
      options.owner.onMismatch();
      throw new ApiError(412, "Аккаунт изменился. Повторите действие.", error.code);
    }
    throw error;
  }

  return data as T;
}

export async function apiRequestParsed<TSchema extends ZodTypeAny>(
  path: string,
  responseSchema: TSchema,
  options: RequestOptions = {},
): Promise<TSchema["_output"]> {
  const data = await apiRequest<unknown>(path, options);
  const parsed = responseSchema.safeParse(data);
  if (!parsed.success) {
    throw new ApiError(
      500,
      `Сервер вернул некорректные данные: ${path}`,
      "API_RESPONSE_INVALID",
    );
  }

  return parsed.data;
}
