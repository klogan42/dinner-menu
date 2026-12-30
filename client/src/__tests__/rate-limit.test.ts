import { describe, it, expect, vi, beforeEach } from "vitest";

const collection = vi.hoisted(() => ({
  createIndex: vi.fn().mockResolvedValue("ok"),
  findOneAndUpdate: vi.fn(),
}));
vi.mock("@/lib/mongodb", () => ({
  clientPromise: Promise.resolve({ db: () => ({ collection: () => collection }) }),
}));

import { clientIp, isRateLimited } from "@/lib/rate-limit";

beforeEach(() => collection.findOneAndUpdate.mockReset());

describe("isRateLimited", () => {
  it("blocks only once the count passes the limit", async () => {
    collection.findOneAndUpdate.mockResolvedValueOnce({ count: 2 }).mockResolvedValueOnce({ count: 3 });
    expect(await isRateLimited("k", 2, 1000)).toBe(false);
    expect(await isRateLimited("k", 2, 1000)).toBe(true);
  });

  it("does not store the raw key, which can contain an email", async () => {
    collection.findOneAndUpdate.mockResolvedValue({ count: 1 });
    await isRateLimited("signin:1.2.3.4:sam@example.test", 2, 1000);
    expect(JSON.stringify(collection.findOneAndUpdate.mock.calls)).not.toContain("sam@");
  });

  it("retries when two first attempts race", async () => {
    collection.findOneAndUpdate
      .mockRejectedValueOnce(Object.assign(new Error("duplicate key"), { code: 11000 }))
      .mockResolvedValueOnce({ count: 2 });
    expect(await isRateLimited("k", 1, 1000)).toBe(true);
  });
});

describe("clientIp", () => {
  it("uses the first forwarded address", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe("1.2.3.4");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});
