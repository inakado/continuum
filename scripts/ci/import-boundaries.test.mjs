import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ESLint } from 'eslint';

const eslint = new ESLint();
const layers = 'boundaries/element-types';
const aliases = 'no-restricted-imports';

async function checkImport(filePath, source, rule) {
  const [result] = await eslint.lintText(`import '${source}';`, { filePath });
  const errors = result.messages.filter(message => message.severity === 2);
  assert.equal(result.warningCount, 0, `Check that ${filePath} is included in lint`);
  assert.deepEqual(errors.map(message => message.ruleId), rule ? [rule] : [], `${filePath} → ${source}`);
}

for (const [file, forbidden, allowed] of [
  ['apps/api/src/Example.ts', '../../web/lib/api/client.ts', '../../../packages/shared/src/index'],
  ['packages/shared/src/Example.ts', '../../../apps/api/src/main', './index'],
  ['packages/shared/src/Example.ts', '../../../apps/web/lib/api/client', './index'],
  ['apps/web/lib/Example.ts', '../../api/src/main', '../../../packages/shared/src/index'],
  ['apps/web/features/student-works/Example.tsx', '../../../api/src/main', '../../lib/api/client'],
]) {
  test(`${file} cannot import ${forbidden}`, async () => {
    await checkImport(file, forbidden, layers);
    await checkImport(file, allowed);
  });
}

for (const [role, own, other] of [
  ['teacher', 'teacher-works/WorkEditor', 'student-works/StudentWorkScreen'],
  ['student', 'student-works/StudentWorkScreen', 'teacher-works/WorkEditor'],
]) {
  for (const file of [`apps/web/features/${role}-works/Example.tsx`, `apps/web/app/${role}/layout.tsx`]) {
    test(`${file} can import features of its own role only`, async () => {
      await checkImport(file, `../../features/${other}`, layers);
      await checkImport(file, `@/features/${other}`, aliases);
      await checkImport(file, `../../features/${own}`);
      await checkImport(file, `@/features/${own}`);
    });
  }
}
