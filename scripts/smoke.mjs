import { pathToFileURL } from "node:url";

export async function runSmoke(env, fetch, log) {
  const { SMOKE_HOST: host = "localhost", API_PORT = "3000", WEB_PORT = "3001" } = env;
  if (host !== "localhost" && host !== "127.0.0.1") {
    log("FAIL SMOKE_HOST (допустимы localhost и 127.0.0.1)");
    return 1;
  }
  for (const [name, port] of Object.entries({ API_PORT, WEB_PORT })) {
    if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535) {
      log(`FAIL ${name} (ожидался порт от 1 до 65535)`);
      return 1;
    }
  }

  const checks = [
    { name: "api:health", port: API_PORT, path: "/health" },
    { name: "api:ready", port: API_PORT, path: "/ready" },
    { name: "web:login", port: WEB_PORT, path: "/login", expectedType: "text/html" },
  ];
  let exitCode = 0;
  for (const { name, port, path, expectedType } of checks) {
    try {
      const res = await fetch(`http://${host}:${port}${path}`, { redirect: "manual" });
      await res.body?.cancel();
      const contentType = res.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
      const wrongType = res.status === 200 && expectedType !== undefined && contentType !== expectedType;
      const ok = res.status === 200 && !wrongType;
      const details = wrongType ? `, ожидался ${expectedType}` : "";
      log(`${ok ? "OK" : "FAIL"} ${name} (HTTP ${res.status}${details})`);
      if (!ok) exitCode = 1;
    } catch {
      log(`FAIL ${name} (ошибка соединения)`);
      exitCode = 1;
    }
  }
  return exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runSmoke(process.env, fetch, console.log);
}
