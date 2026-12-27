import { lstat, mkdir, open, rmdir, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { apiClient, normalizeApiPrefix, normalizeOrigin, privateDirectory, readJson } from './client.mjs';

// Keychain and the config cannot be changed in one transaction.
export async function changeProfile(configPath, operation) {
  await privateDirectory(dirname(configPath));
  const lock = configPath + '.busy';
  try {
    await mkdir(lock, { mode: 0o700 });
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('Профиль занят. Завершите connect или disconnect. После аварийного выхода см. инструкцию Reviewer.');
    throw error;
  }
  try { return await operation(); }
  finally { await rmdir(lock); }
}

export async function ensureNewProfile(configPath) {
  try { await lstat(configPath); }
  catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  throw new Error('Профиль уже подключён. Сначала disconnect. Для другого сайта используйте другое имя профиля.');
}

export async function readProfile(configPath, readKey, fetcher = fetch) {
  const file = await open(configPath, 'r').catch((error) => {
    if (error.code === 'ENOENT') throw new Error('Нет профиля. Человек должен выполнить connect в терминале.');
    throw error;
  });
  try {
    // Keep the inode open across Keychain lookup. Even reconnecting to the
    // same URL creates a new file. Independent read-only commands can overlap.
    const before = await file.stat({ bigint: true });
    const config = await readJson(file).catch(() => { throw new Error('Не удалось прочитать профиль. Проверьте подключение.'); });
    const origin = normalizeOrigin(config.origin, config.dev === true);
    const apiPrefix = normalizeApiPrefix(config.apiPrefix);
    const key = await readKey();
    const after = await stat(configPath, { bigint: true }).catch(() => null);
    if (!after || before.dev !== after.dev || before.ino !== after.ino || before.mtimeNs !== after.mtimeNs) {
      throw new Error('Профиль изменился. Запрос отменён. Проверьте подключение и повторите команду.');
    }
    return { origin, apiPrefix, api: apiClient(origin, key, fetcher, apiPrefix) };
  } finally { await file.close(); }
}
