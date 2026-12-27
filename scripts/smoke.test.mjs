import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { runSmoke } from "./smoke.mjs";

const html = (status = 200) => new Response("private-body", {
  status, headers: { "content-type": "text/html; charset=utf-8" },
});

const healthy = (url) => url.endsWith("/login") ? html() : Response.json({ status: "ok" });

async function smoke(env = {}, respond = healthy) {
  const logs = [];
  const fetch = mock.fn(respond);
  const exitCode = await runSmoke(env, fetch, (line) => logs.push(line));
  const calls = fetch.mock.calls.map((call) => call.arguments);
  return { exitCode, logs: logs.join("\n"), calls };
}

test("only HTTP 200 succeeds for login and error bodies stay private", async () => {
  for (const status of [500, 404, 201]) {
    const result = await smoke({}, (url) => url.endsWith("/login") ? html(status) : healthy(url));
    assert.equal(result.exitCode, 1);
    assert.match(result.logs, new RegExp(`FAIL web:login .*${status}`));
    assert.doesNotMatch(result.logs, /private-body/);
  }
});

test("defaults to localhost and accepts only explicit local ports and loopback", async () => {
  for (const [env, api, web] of [
    [{}, "localhost:3000", "localhost:3001"],
    [{ SMOKE_HOST: "127.0.0.1", API_PORT: "46371", WEB_PORT: "46372" }, "127.0.0.1:46371", "127.0.0.1:46372"],
  ]) {
    const { exitCode, calls } = await smoke(env);
    assert.equal(exitCode, 0);
    assert.deepEqual(calls.map(([url]) => url), [
      `http://${api}/health`, `http://${api}/ready`, `http://${web}/login`,
    ]);
  }
});

test("rejects invalid configuration before any request", async () => {
  for (const env of [
    { SMOKE_HOST: "external.invalid" }, { SMOKE_HOST: "localhost@external.invalid" },
    { WEB_PORT: "3001@external.invalid" }, { API_PORT: "0" }, { API_PORT: "65536" }, { WEB_PORT: "" },
  ]) {
    const { exitCode, calls, logs } = await smoke(env);
    assert.equal(exitCode, 1);
    assert.equal(calls.length, 0);
    assert.match(logs, new RegExp(Object.keys(env)[0]));
    assert.doesNotMatch(logs, /external\.invalid/);
  }
});

test("no endpoint follows redirects or reveals Location", async () => {
  const { exitCode, calls, logs } = await smoke({}, () =>
    new Response(null, { status: 302, headers: { location: "https://external.invalid", "content-type": "text/html" } }));
  assert.equal(exitCode, 1);
  assert.equal(calls.length, 3);
  assert.ok(calls.every(([, options]) => options.redirect === "manual"));
  assert.equal(logs.match(/FAIL .*302/g)?.length, 3);
  assert.doesNotMatch(logs, /external\.invalid/);
});

test("reports transport failure, unready API and non-HTML login without private details", async () => {
  const { exitCode, logs } = await smoke({}, (url) => {
    if (url.endsWith("/health")) throw new Error("private-detail");
    if (url.endsWith("/ready")) return new Response("private-body", { status: 503 });
    return new Response("private-body", { headers: { "content-type": "text/html-other" } });
  });
  assert.equal(exitCode, 1);
  assert.match(logs, /FAIL api:health/);
  assert.match(logs, /FAIL api:ready .*503/);
  assert.match(logs, /FAIL web:login .*200.*text\/html/);
  assert.doesNotMatch(logs, /private-/);
});
