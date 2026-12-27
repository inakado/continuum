import { randomUUID } from 'node:crypto';
import { link, lstat, unlink, writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { readJson } from './client.mjs';

export async function checkReceipt(path, matches) {
  const info = await lstat(path).catch(error => { if (error.code !== 'ENOENT') throw error; });
  if (!info) return false;
  if (info.isFile() && info.size <= 2 * 1024 * 1024 && matches(await readJson(path).catch(() => null))) return true;
  throw new Error('Путь квитанции занят другим файлом. Файлы сохранены.');
}

export async function writeReceipt(path, receipt) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(receipt, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  try {
    // Publish the complete file atomically, without replacing a file that appeared during the request.
    await link(temporary, path);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const matching = await checkReceipt(path, previous => {
      // Retain the original timestamp when resuming cleanup of the same job.
      const expected = receipt.cleanedAt && typeof previous?.cleanedAt === 'string'
        ? { ...receipt, cleanedAt: previous.cleanedAt } : receipt;
      return isDeepStrictEqual(previous, expected);
    });
    if (!matching) throw error;
  } finally {
    await unlink(temporary);
  }
}
