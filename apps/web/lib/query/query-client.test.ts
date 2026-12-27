import { MutationObserver, onlineManager } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { createQueryClient } from './query-client';

afterEach(() => { onlineManager.setOnline(true); });

it('does not send an offline write after the original screen has been closed', async () => {
  const client = createQueryClient();
  const sentAfterReconnect = vi.fn();
  const transport = vi.fn(async () => {
    if (!onlineManager.isOnline()) throw new TypeError('Offline');
    sentAfterReconnect();
  });
  onlineManager.setOnline(false);
  const observer = new MutationObserver(client, { mutationFn: transport });
  const leave = observer.subscribe(() => {});
  const result = observer.mutate().then(() => 'success', () => 'rejected');
  await vi.waitFor(() => {
    const state = observer.getCurrentResult();
    expect(state.isPaused || state.isError).toBe(true);
  });
  const paused = observer.getCurrentResult().isPaused;
  leave();
  onlineManager.setOnline(true);
  await client.resumePausedMutations();
  const outcome = await result;
  expect(sentAfterReconnect).not.toHaveBeenCalled();
  expect(paused).toBe(false);
  expect(outcome).toBe('rejected');
  client.clear();
});

it('retains explicit retries and never repeats a successful write on reconnect', async () => {
  const client = createQueryClient();
  const send = vi.fn().mockRejectedValueOnce(new TypeError('Interrupted')).mockResolvedValueOnce('saved');
  const mutation = client.getMutationCache().build(client, { mutationFn: send });
  await expect(mutation.execute(undefined)).rejects.toThrow('Interrupted');
  expect(send).toHaveBeenCalledOnce();
  await expect(mutation.execute(undefined)).resolves.toBe('saved');
  await client.resumePausedMutations();
  expect(send).toHaveBeenCalledTimes(2);
  client.clear();
});
