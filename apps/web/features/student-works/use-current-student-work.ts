"use client";
import { useCurrentWorkOwner } from '@/features/auth/useCurrentWorkOwner';

// Consuming the query signal also cancels the cache write when the last observer leaves.
export async function readStudentWork<T>(signal: AbortSignal, read: () => Promise<T>) {
  const value = await read();
  signal.throwIfAborted();
  return value;
}

export function useCurrentStudentWork() {
  return useCurrentWorkOwner('student');
}
