import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fileExists, readFile, repoRoot, walkFiles } from "./_shared.mjs";

const sourceRoot = "apps/api/src";
const outputPath = "documents/generated/api-routes.md";
const checkOnly = process.argv.includes("--check");
const httpMethods = new Map([
  ["Get", "GET"],
  ["Post", "POST"],
  ["Put", "PUT"],
  ["Patch", "PATCH"],
  ["Delete", "DELETE"],
]);

function extractStringArgument(rawArguments) {
  const trimmed = rawArguments.trim();
  if (!trimmed) {
    return "";
  }

  const stringMatch = /^['"`]([^'"`]*)['"`]/.exec(trimmed);
  return stringMatch ? stringMatch[1] : trimmed;
}

function normalizeRoute(prefix, suffix) {
  const parts = [prefix, suffix]
    .map((part) => part.trim().replace(/^\/+|\/+$/g, ""))
    .filter(Boolean);
  return `/${parts.join("/")}`;
}

export function parseController(filePath, text) {
  const controllerMatch = /@Controller\s*\(([^)]*)\)/.exec(text);
  if (!controllerMatch) {
    return [];
  }

  const prefix = extractStringArgument(controllerMatch[1]);
  const routes = [];
  const lines = text.split(/\r?\n/);
  let pendingRoute = null;

  function missingHandler(route) {
    return new Error(`${filePath}:${route.line} — не найден обработчик ${route.method} ${route.path}`);
  }

  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index].trim();
    // Nest decorators can share a line with each other and the handler.
    while (line.startsWith("@")) {
      const decorator = /^@(\w+)\s*(?:\(([^()]*)\)\s*)?/.exec(line);
      if (!decorator) break;
      line = line.slice(decorator[0].length);
      const method = httpMethods.get(decorator[1]);
      if (!method) continue;

      if (pendingRoute) throw missingHandler(pendingRoute);
      if (decorator[2] === undefined) {
        throw new Error(`${filePath}:${index + 1} — не удалось разобрать маршрут ${method}`);
      }
      pendingRoute = {
        method,
        path: normalizeRoute(prefix, extractStringArgument(decorator[2])),
        line: index + 1,
      };
    }

    if (!pendingRoute || !line || line.startsWith("//")) {
      continue;
    }

    const methodMatch = /^(?:public\s+|private\s+|protected\s+)?(?:async\s+)?(\w+)\s*\(/.exec(line);
    if (!methodMatch) throw missingHandler(pendingRoute);

    routes.push({
      ...pendingRoute,
      handler: methodMatch[1],
      filePath,
    });
    pendingRoute = null;
  }

  if (pendingRoute) throw missingHandler(pendingRoute);
  return routes;
}

function escapeTableCell(value) {
  return value.replace(/\|/g, "\\|");
}

function render() {
  const controllerFiles = walkFiles(sourceRoot, (relativePath) => relativePath.endsWith("controller.ts"));
  const routes = controllerFiles.flatMap((filePath) => parseController(filePath, readFile(filePath))).sort((a, b) => {
    const pathCompare = a.path.localeCompare(b.path);
    if (pathCompare !== 0) {
      return pathCompare;
    }
    return a.method.localeCompare(b.method);
  });
  const routeGroups = new Map();

  const lines = [
    "# generated/api-routes",
    "",
    "Статус: сгенерированный каталог HTTP routes из Nest controllers. Не редактировать вручную.",
    "",
    "## Source of truth",
    "",
    `- \`${sourceRoot}/**/*controller.ts\``,
    "- Regenerate: `pnpm docs:generate`",
    "- Drift check: `pnpm docs:check:generated`",
    "",
    "## Routes",
    "",
    "| Method | Path | Handler | Source |",
    "| --- | --- | --- | --- |",
  ];

  for (const route of routes) {
    const routeKey = `${route.method} ${route.path}`;
    const routeGroup = routeGroups.get(routeKey) ?? [];
    routeGroup.push(route);
    routeGroups.set(routeKey, routeGroup);

    const source = `${route.filePath}:${route.line}`;
    lines.push(
      `| \`${route.method}\` | \`${escapeTableCell(route.path)}\` | \`${route.handler}\` | \`${source}\` |`,
    );
  }

  const collisions = [...routeGroups.entries()]
    .filter(([, group]) => group.length > 1)
    .sort(([left], [right]) => left.localeCompare(right));

  if (collisions.length > 0) {
    lines.push("", "## Route collisions", "");
    lines.push("Эти пары требуют ручной проверки: Nest обработает только один из конкурирующих handlers для одинакового HTTP method + path.", "");
    for (const [routeKey, group] of collisions) {
      const sources = group.map((route) => `\`${route.filePath}:${route.line}#${route.handler}\``).join(", ");
      lines.push(`- \`${routeKey}\`: ${sources}`);
    }
  }

  lines.push("");
  return lines.join("\n");
}

function writeOrCheck(content) {
  const outputAbsolutePath = path.join(repoRoot, outputPath);
  if (!checkOnly) {
    fs.writeFileSync(outputAbsolutePath, content);
    return;
  }

  const current = fileExists(outputPath) ? readFile(outputPath) : "";
  if (current === content) {
    return;
  }

  console.error(`${outputPath} не синхронизирован с ${sourceRoot}. Запусти pnpm docs:generate.`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeOrCheck(render());
}
