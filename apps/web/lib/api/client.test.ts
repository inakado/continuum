import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { apiRequestParsed } from "./client";

afterEach(() => vi.unstubAllGlobals());

describe("apiRequestParsed", () => {
  it("sends files unchanged with the declared content type and session cookie", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => '{"ok":true}',
    });
    vi.stubGlobal("fetch", fetchMock);
    const file = new File(["%PDF-"], "Конспект.pdf");

    await apiRequestParsed("/upload", z.object({ ok: z.boolean() }), {
      method: "PUT",
      owner: { userId: "owner", onMismatch: vi.fn() },
      body: file,
      contentType: "application/pdf",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/upload"),
      expect.objectContaining({
        method: "PUT",
        body: file,
        credentials: "include",
        headers: { Accept: "application/json", "Content-Type": "application/pdf", "x-continuum-user-id": "owner" },
      }),
    );
  });
});

it.each(['POST', 'PUT', 'PATCH', 'DELETE'] as const)('rejects an unbound %s before sending anything', async method => {
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  await expect(apiRequestParsed('/write', z.unknown(), { method, owner: null })).rejects.toMatchObject({ code: 'REQUEST_NOT_SENT' });
  expect(request).not.toHaveBeenCalled();
});

it('keeps ordinary expiry and conflicts distinct from a user change during an availability check', async () => {
  const owner = { userId: 'first', onMismatch: vi.fn() };
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  for (const [status, code] of [[401, 'AUTH_REQUIRED'], [409, 'REVISION'], [412, 'VERSION_CHANGED'], [412, 'SESSION_USER_CHANGED']] as const) {
    request.mockResolvedValueOnce(Response.json({ code }, { status }));
    await expect(apiRequestParsed('/availability', z.unknown(), { owner })).rejects.toMatchObject({ status, code });
    expect(owner.onMismatch).toHaveBeenCalledTimes(code === 'SESSION_USER_CHANGED' ? 1 : 0);
  }
  expect(request.mock.calls[0][1].headers['x-continuum-user-id']).toBe('first');
});
