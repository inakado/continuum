import { ApiError } from '@/lib/api/client';

// A failed authentication or a rate limit on retry says nothing about a previous attempt.
// Rebuild the request only after validation, a conflict or a missing resource.
export function requiresNewWorkRequest(error: unknown) {
  return error instanceof ApiError && [400, 404, 409, 410, 422].includes(error.status);
}
