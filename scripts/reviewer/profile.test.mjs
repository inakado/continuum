import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { writeJson } from './client.mjs';
import { changeProfile, ensureNewProfile, readProfile } from './profile.mjs';

const original = { version: 1, origin: 'https://first.invalid', dev: false, apiPrefix: '/api' };
async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'reviewer-profile-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, 'profiles', 'qa.json');
  await writeJson(path, original);
  return path;
}

test('profile: replacement or removal during credential lookup stops before sending', async (t) => {
  for (const replacement of [null, { ...original, origin: 'https://second.invalid' }, original]) {
    const path = await fixture(t);
    let sent = false;
    const readKey = async () => {
      await unlink(path);
      if (replacement) await writeJson(path, replacement);
      return randomUUID();
    };
    const fetcher = async () => { sent = true; return Response.json({}); };
    await assert.rejects(async () => {
      const { api } = await readProfile(path, readKey, fetcher);
      await api('/reviewer/v1/me');
    }, /Профиль изменился/);
    assert.equal(sent, false);
  }
});

test('profile: stable v1 supports parallel reads and keeps the key inside the client', async (t) => {
  const path = await fixture(t);
  const key = randomUUID();
  const fetcher = async (target, { headers }) => {
    assert.equal(target, original.origin + '/api/reviewer/v1/me');
    assert.ok(headers.authorization === 'Bearer ' + key);
    return Response.json({ ok: true });
  };
  await Promise.all([1, 2].map(async () => {
    const result = await readProfile(path, () => key, fetcher);
    assert.deepEqual(Object.keys(result).sort(), ['api', 'apiPrefix', 'origin']);
    assert.deepEqual(await result.api('/reviewer/v1/me'), { ok: true });
  }));
  await unlink(path);
  await assert.rejects(readProfile(path, () => assert.fail('unexpected credential lookup'), fetcher), /Нет профиля/);
});

test('profile: one mutation per profile, another profile stays usable, failure releases the lock', async (t) => {
  const path = await fixture(t);
  const other = join(path, '..', 'other.json');
  await changeProfile(path, async () => {
    await assert.rejects(changeProfile(path, async () => assert.fail('overlap')), /Профиль занят/);
    assert.equal(await changeProfile(other, async () => true), true);
  });
  await assert.rejects(changeProfile(path, async () => { throw new Error('cancelled'); }), /cancelled/);
  await unlink(path);
  assert.equal(await changeProfile(path, async () => true), true);
});

test('profile: unreadable configuration remains occupied, never sent or printed', async (t) => {
  const path = await fixture(t);
  await writeFile(path, 'invalid example text');
  await assert.rejects(ensureNewProfile(path), /уже подключён/);
  await assert.rejects(readProfile(path, () => assert.fail('unexpected credential lookup')), {
    message: 'Не удалось прочитать профиль. Проверьте подключение.',
  });
  await unlink(path);
  await ensureNewProfile(path);
});
