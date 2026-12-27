import assert from "node:assert/strict";
import { test } from "node:test";
import { parseController } from "./generate-api-routes.mjs";

const filePath = "example.controller.ts";

test("preserves inline and multiline routes with stacked decorators", () => {
  const source = `@Controller('reviewer/v1')
export class ExampleController {
  @Get('me') @Header('Cache-Control', 'no-store') me(@Req() req: Request) {}
  @Put('reports/:id') @ReviewerAccess('draft:write') @Header('Cache-Control', 'no-store') async reserve() {}
  @Post('publications')
  @Header('Cache-Control', 'no-store')
  public async publish() {}
  @Delete(':id') revoke() {}
  @Header('Cache-Control', 'no-store') @Get() list() {}
}`;
  assert.deepEqual(parseController(filePath, source), [
    { method: "GET", path: "/reviewer/v1/me", handler: "me", line: 3, filePath },
    { method: "PUT", path: "/reviewer/v1/reports/:id", handler: "reserve", line: 4, filePath },
    { method: "POST", path: "/reviewer/v1/publications", handler: "publish", line: 5, filePath },
    { method: "DELETE", path: "/reviewer/v1/:id", handler: "revoke", line: 8, filePath },
    { method: "GET", path: "/reviewer/v1", handler: "list", line: 9, filePath },
  ]);
});

test("reports an unsupported multiline HTTP decorator instead of dropping its route", () => {
  const source = `@Controller()
export class ExampleController {
  @Get(
    'me'
  ) me() {}
}`;
  assert.throws(() => parseController(filePath, source), /example\.controller\.ts:3.*GET/);
});

test("fails at the original route when a handler cannot be identified", () => {
  for (const tail of ["", "@Get('second') second() {}", "handler = () => {}"]) {
    const source = `@Controller()
export class ExampleController {
  @Patch('first')
  ${tail}`;
    assert.throws(() => parseController(filePath, source), /example\.controller\.ts:3/);
  }
});
