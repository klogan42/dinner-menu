import { describe, it, expect, vi, beforeEach } from "vitest";
import { ApiError } from "@/lib/api";
import { safeNextPath } from "@/lib/next-path";
import type { ShoppingAction } from "@/lib/shopping";

const tick = (key: string): ShoppingAction => ({ type: "check", key, checked: true });
const storage = new Map<string, string>();

// A fresh copy each time stands in for reopening the app
async function open() {
  vi.resetModules();
  const outbox = await import("@/lib/shopping-outbox");
  const { ApiError: Err } = await import("@/lib/api");
  const handlers = { send: vi.fn().mockResolvedValue(undefined), onSent: vi.fn(), onRejected: vi.fn() };
  return { ...outbox, handlers, Err: Err as typeof ApiError };
}

beforeEach(() => {
  storage.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
  });
});

describe("shopping outbox", () => {
  it("keeps changes made offline, even after reopening, and sends them in order", async () => {
    const first = await open();
    first.handlers.send.mockRejectedValue(new TypeError("offline"));
    first.queueAction(tick("a"));
    first.queueAction(tick("b"));
    await first.flushOutbox(first.handlers);
    expect(first.getOutbox()).toMatchObject({ stalled: true, queue: [tick("a"), tick("b")] });
    expect(first.handlers.send).toHaveBeenCalledTimes(1);

    const second = await open();
    await second.flushOutbox(second.handlers);
    expect(second.handlers.send.mock.calls.map(([action]) => action)).toEqual([tick("a"), tick("b")]);
    expect(second.getOutbox()).toEqual({ stalled: false, queue: [] });
  });

  it("drops a change the server refuses, but keeps one it can't take right now", async () => {
    const app = await open();
    app.queueAction(tick("bad"));
    app.queueAction(tick("later"));
    app.handlers.send.mockRejectedValueOnce(new app.Err(400)).mockRejectedValueOnce(new app.Err(503));
    await app.flushOutbox(app.handlers);
    expect(app.handlers.onRejected).toHaveBeenCalledTimes(1);
    expect(app.getOutbox().queue).toEqual([tick("later")]);
  });

  it("doesn't bring changes back after signing out mid-send", async () => {
    const app = await open();
    app.queueAction(tick("a"));
    app.handlers.send.mockImplementation(async () => app.clearOutbox());
    await app.flushOutbox(app.handlers);
    expect(app.handlers.onSent).not.toHaveBeenCalled();
    expect(app.getOutbox().queue).toEqual([]);
  });
});

describe("safeNextPath", () => {
  it.each(["/join/abc", "/app/connect?challenge=x"])("allows %s", (path) => expect(safeNextPath(path)).toBe(path));
  it.each([undefined, "https://evil.test", "//evil.test", "/join/../\\evil.test", "/recipes", "javascript:alert(1)", ["/join/a"]])(
    "turns %s into a page of ours",
    (path) => expect(safeNextPath(path)).toMatch(/^\/(?![/\\])/)
  );
});
