import { describe, it, expect, vi, afterEach } from "vitest";
import { MutationObserver } from "@tanstack/react-query";
import { createQueryClient } from "@/lib/query-client";
import { LOAD_ERROR, SAVE_ERROR, dismissNotice, getNotice } from "@/lib/notify";
import { deleteAccount, saveAccountName } from "@/lib/account";

afterEach(() => {
  dismissNotice();
  vi.unstubAllGlobals();
});

describe("failed requests are reported", () => {
  it("shows a save error when any mutation fails", async () => {
    const observer = new MutationObserver(createQueryClient(), {
      mutationFn: async () => {
        throw new Error("500");
      },
    });
    await expect(observer.mutate()).rejects.toThrow("500");
    expect(getNotice()?.text).toBe(SAVE_ERROR);
  });

  it("shows a load error when a query fails", async () => {
    await createQueryClient()
      .fetchQuery({ queryKey: ["x"], queryFn: async () => Promise.reject(new Error("500")), retry: false })
      .catch(() => {});
    expect(getNotice()?.text).toBe(LOAD_ERROR);
  });
});

describe.each([
  ["saveAccountName", () => saveAccountName("Sam")],
  ["deleteAccount", () => deleteAccount()],
])("%s", (_name, run) => {
  it("is true only when the server succeeds", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    expect(await run()).toBe(true);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
    expect(await run()).toBe(false);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    expect(await run()).toBe(false);
  });
});
