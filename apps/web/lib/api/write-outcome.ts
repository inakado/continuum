import { onlineManager } from '@tanstack/react-query';
import { ApiError } from './client';

export function assertWriteOnline() {
  if (!onlineManager.isOnline()) throw new ApiError(0, 'Нет сети. Запрос не отправлен. Повторите после подключения.', 'REQUEST_NOT_SENT');
}

// Describes one attempt only. A later rejection cannot disprove an earlier write.
export function isWriteUnconfirmed(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  if (error.code === 'REQUEST_NOT_SENT') return false;
  return error.status < 400 || error.status === 408 || error.status >= 500;
}
