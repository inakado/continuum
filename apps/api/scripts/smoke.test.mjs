import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspect } from 'node:util';

let runId = 0;
const privateData = 'private-smoke-fixture';
const signedIn = () => Response.json({ user: { id: 'owner' }, token: privateData }, { headers: { 'set-cookie': 'sid=fixture; HttpOnly' } });

async function run(t, name, respond) {
  const calls = [], output = [];
  const runtime = Object.create(process, { env: { value: { API_URL: 'https://api.invalid', TEACHER_LOGIN: privateData } } });
  // Both CLI scripts start on import. Replace fetch first, with no fallback to a real request.
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url, options });
    return respond(new URL(url), options, calls.length);
  });
  t.mock.getter(globalThis, 'process', () => runtime);
  t.mock.method(console, 'log', (line) => output.push(line));
  t.mock.method(console, 'error', (line) => output.push(line));
  let failure;
  try {
    await import(`./smoke-${name}.mjs?run=${++runId}`);
  } catch (error) {
    failure = error;
  } finally {
    t.mock.restoreAll();
  }
  return { calls, failure, output: output.join('\n') };
}

function failedSafely(result, expected) {
  assert.ok(result.failure);
  assert.doesNotMatch(inspect(result.failure) + result.output, /private-smoke-fixture/);
  assert.match(result.failure.message, expected);
}

function library({ pathname, searchParams }, options) {
  if (pathname === '/auth/sign-in/username') return signedIn();
  if (pathname === '/me') return Response.json({ user: { id: 'student' } });
  if (pathname === '/teacher/library/sections') return Response.json({ id: 'section' });
  if (pathname === '/teacher/library/lessons') return Response.json({ id: 'lesson', title: 'Lesson' });
  if (pathname.endsWith('/publish') || pathname.endsWith('/access-grants')) return new Response(null, { status: 204 });
  if (pathname.endsWith('/upload')) return Response.json({ id: searchParams.get('type') });
  if (pathname === '/student/library') return Response.json({ gradeBands: [{ sections: [{ lessons: [{ id: 'lesson', title: 'Lesson' }] }] }] });
  if (pathname === '/student/library/lessons/lesson') return Response.json({
    id: 'lesson', section: { id: 'section' }, artifacts: [{ id: 'pdf' }, { id: 'tasks_pdf' }],
  });
  if (pathname.endsWith('/view')) return Response.json({ url: 'https://api.invalid' + pathname.replace(/view$/, 'content') });
  throw new Error(`Unexpected request: ${options.method} ${pathname}`);
}

for (const script of ['auth', 'library']) {
  test(`${script} keeps transport failures and redirects private`, async (t) => {
    const unavailable = await run(t, script, () => { throw new Error(privateData); });
    failedSafely(unavailable, /request failed/i);
    const redirected = await run(t, script, () => new Response(privateData, {
      status: 307, headers: { location: `https://redirect.invalid/${privateData}` },
    }));
    failedSafely(redirected, /307/);
    assert.equal(redirected.calls.length, 1);
    assert.equal(redirected.calls[0].options.redirect, 'manual');
  });
}

test('auth reports only the failed step and status, including an unexpected successful response', async (t) => {
  for (const status of [500, 201]) {
    const result = await run(t, 'auth', () => Response.json({ user: { id: 'owner' }, token: privateData }, { status }));
    failedSafely(result, new RegExp(`username sign-in.*${status}.*200`));
  }
});

test('auth completes the login, session, foreign-origin and logout checks', async (t) => {
  const result = await run(t, 'auth', (_url, _options, n) => n === 1
    ? signedIn() : new Response(null, { status: [200, 200, 200, 403, 200, 401][n - 1] }));
  assert.ifError(result.failure);
  assert.equal(result.calls.length, 6);
  for (const index of [3, 4]) assert.equal(result.calls[index].options.headers['x-continuum-user-id'], 'owner');
  assert.ok(result.calls.every(({ options }) => options.redirect === 'manual'));
  assert.match(result.output, /Better Auth smoke passed/);
});

test('auth also rejects redirects after setting the session cookie', async (t) => {
  const result = await run(t, 'auth', (_url, _options, n) => n === 1
    ? signedIn() : new Response(privateData, { status: 302, headers: { location: 'https://redirect.invalid/' } }));
  failedSafely(result, /session.*302/);
  assert.equal(result.calls.length, 2);
  assert.equal(result.calls[1].options.headers.cookie, 'sid=fixture');
  assert.equal(result.calls[1].options.redirect, 'manual');
});

test('library never prints sign-in, JSON, upload or malformed response details', async (t) => {
  for (const [path, response, expected] of [
    ['/sign-in/username', new Response(privateData, { status: 401 }), /401/],
    ['/me', Response.json({ user: privateData }, { status: 403 }), /403/],
    ['/me', new Response(privateData, { status: 502 }), /502/],
    ['/me', new Response(privateData), /invalid JSON/i],
    ['/upload', new Response(privateData, { status: 400 }), /400/],
    ['/upload', new Response(privateData), /invalid JSON/i],
  ]) {
    const result = await run(t, 'library', (url, options) => url.pathname.endsWith(path) ? response : library(url, options));
    failedSafely(result, expected);
  }
});

test('library sends the session only to the two expected PDF endpoints and never follows redirects', async (t) => {
  let pdf;
  const result = await run(t, 'library', (url, options) => {
    if (url.pathname.endsWith('/upload')) pdf = options.body;
    if (url.pathname.endsWith('/content')) return new Response(pdf);
    return library(url, options);
  });
  assert.ifError(result.failure);
  for (const { options } of result.calls) {
    if (options.headers?.cookie && ['POST', 'PATCH', 'PUT'].includes(options.method)) {
      assert.equal(options.headers['x-continuum-user-id'], 'owner');
    }
  }
  const downloads = result.calls.filter(({ url }) => new URL(url).pathname.endsWith('/content'));
  assert.deepEqual(downloads.map(({ url }) => url), ['pdf', 'tasks_pdf'].map(id =>
    `https://api.invalid/student/library/artifacts/${id}/content`));
  assert.ok(downloads.every(({ options }) => options.headers.cookie === 'sid=fixture'));
  assert.ok(result.calls.every(({ options }) => options.redirect === 'manual'));
  assert.match(result.output, /Library smoke passed/);
});

test('library refuses an unexpected PDF destination before sending cookies', async (t) => {
  const result = await run(t, 'library', (url, options) => {
    if (url.pathname.endsWith('/view')) return Response.json({ url: `https://storage.invalid/file?signature=${privateData}` });
    return library(url, options);
  });
  failedSafely(result, /Unexpected PDF endpoint/);
  assert.ok(result.calls.every(({ url }) => new URL(url).origin === 'https://api.invalid'));
});

test('library reports failed PDF reads without printing private details', async (t) => {
  const result = await run(t, 'library', (url, options) => {
    if (url.pathname.endsWith('/content')) throw new Error(privateData);
    return library(url, options);
  });
  failedSafely(result, /request failed/i);
});

test('library rejects wrong responses without dumping titles, IDs or signed redirects', async (t) => {
  for (const [path, response, expected] of [
    ['/student/library', Response.json({ gradeBands: [{ sections: [{ lessons: [{ id: 'lesson', title: privateData }] }] }] }), /catalog/],
    ['/student/library/lessons/lesson', Response.json({ id: 'lesson', section: { id: 'section' }, artifacts: [{ id: privateData }] }), /files/],
    ['/student/library/artifacts/pdf/content', new Response(null, { status: 302, headers: { location: `https://redirect.invalid/${privateData}` } }), /302/],
    ['/student/library/artifacts/pdf/content', new Response(privateData), /PDF content/],
  ]) {
    const result = await run(t, 'library', (url, options) => url.pathname === path ? response : library(url, options));
    failedSafely(result, expected);
    assert.equal(result.calls.at(-1).options.redirect, 'manual');
  }
});
