import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

type Doc = Record<string, unknown>;
const inserted = vi.hoisted(() => ({}) as Record<string, Doc[]>);
const limited = vi.hoisted(() => vi.fn());
const seedNewUser = vi.hoisted(() => vi.fn());

vi.mock("@/lib/mongodb", () => ({
  clientPromise: Promise.resolve({
    db: () => ({
      collection: (name: string) => ({
        createIndex: async () => "ok",
        insertOne: async (doc: Doc) => {
          (inserted[name] ??= []).push(doc);
          return { insertedId: "u1" };
        },
        findOne: async (filter: { _id: string; expiresAt: { $gt: Date } }) =>
          inserted[name]?.find((d) => d._id === filter._id && (d.expiresAt as Date) > filter.expiresAt.$gt) ?? null,
      }),
    }),
  }),
}));
vi.mock("@/lib/seed-user", () => ({ seedNewUser }));
vi.mock("@/lib/rate-limit", () => ({ isRateLimited: limited, clientIp: () => "ip" }));

import { POST as start } from "@/app/api/app/start/route";
import { userIdForToken } from "@/lib/app-tokens";

const request = (body: string) => new NextRequest("http://localhost/api/app/start", { method: "POST", body });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  for (const name of Object.keys(inserted)) delete inserted[name];
  limited.mockResolvedValue(false);
});

describe("POST /api/app/start", () => {
  it("creates an account from a name alone", async () => {
    const res = await start(request(JSON.stringify({ name: " Sam " })));
    expect(res.status).toBe(201);
    const { id, token } = await res.json();
    expect(id).toBe("u1");
    expect(inserted.users).toEqual([{ name: "Sam", createdAt: expect.any(Date) }]);
    expect(seedNewUser).toHaveBeenCalledWith(expect.anything(), "u1");
    // Only a hash is stored
    expect(JSON.stringify(inserted.appTokens)).not.toContain(token);
  });

  it("gives a token that still works after years away", async () => {
    const { token } = await (await start(request(JSON.stringify({ name: "Sam" })))).json();
    vi.useFakeTimers({ now: new Date("2060-01-01"), toFake: ["Date"] });
    expect(await userIdForToken(token)).toBe("u1");
  });

  it("rejects a missing or bad name", async () => {
    for (const body of ["not json", "{}", '{"name":"  "}', JSON.stringify({ name: "x".repeat(101) })]) {
      expect((await start(request(body))).status).toBe(400);
    }
    expect(inserted.users).toBeUndefined();
  });

  it("limits how many one address can create", async () => {
    limited.mockResolvedValue(true);
    expect((await start(request(JSON.stringify({ name: "Sam" })))).status).toBe(429);
    expect(inserted.users).toBeUndefined();
  });
});
