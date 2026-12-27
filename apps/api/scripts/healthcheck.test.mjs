import assert from 'node:assert/strict';
import { test } from 'node:test';

for (const status of [200, 302, 503, 'offline']) {
  test(`container health check handles ${status}`, async (t) => {
    const runtime = Object.create(process, { exitCode: { value: 0, writable: true } });
    const fetch = t.mock.method(globalThis, 'fetch', async () => {
      if (status === 'offline') throw new TypeError('offline');
      return new Response(null, { status });
    });
    t.mock.getter(globalThis, 'process', () => runtime);
    await import(`./healthcheck.mjs?case=${status}`);

    assert.equal(fetch.mock.callCount(), 1);
    const [url, options] = fetch.mock.calls[0].arguments;
    assert.equal(url, 'http://127.0.0.1:3000/health');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(runtime.exitCode, status === 200 ? 0 : 1);
  });
}
