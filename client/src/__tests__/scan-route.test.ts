import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({ parse: vi.fn(), isRateLimited: vi.fn(), requireUserId: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireUserId: mocks.requireUserId }));
vi.mock("@/lib/rate-limit", () => ({ isRateLimited: mocks.isRateLimited, clientIp: () => "1.2.3.4" }));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = { messages: { parse: mocks.parse } };
  },
}));

import { POST } from "@/app/api/recipes/scan/route";

const page = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString("base64");
const reading = {
  title: " Ranch Corn Dip ",
  description: "",
  ingredients: ["1/2 cup bacon bits", " "],
  steps: ["Mix everything\ntogether"],
  prepTimeMinutes: null,
  cookTimeMinutes: 180,
  servings: 0,
};
const run = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/recipes/scan", { method: "POST", body: JSON.stringify(body) }));

describe("POST /api/recipes/scan", () => {
  beforeEach(() => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.requireUserId.mockReset().mockResolvedValue({ userId: "u1" });
    mocks.isRateLimited.mockReset().mockResolvedValue(false);
    mocks.parse.mockReset().mockResolvedValue({ stop_reason: "end_turn", parsed_output: reading });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("returns what was read, tidied to what a recipe can hold", async () => {
    const res = await run({ pages: [page, page] });
    expect(await res.json()).toEqual({
      ...reading,
      title: "Ranch Corn Dip",
      ingredients: ["1/2 cup bacon bits"],
      steps: ["Mix everything together"],
      servings: null,
    });
    const { content } = mocks.parse.mock.calls[0][0].messages[0];
    expect(content.map((block: { type: string }) => block.type)).toEqual(["image", "image", "text"]);
  });

  it("needs a sign-in", async () => {
    mocks.requireUserId.mockResolvedValue({ error: NextResponse.json({}, { status: 401 }) });
    expect((await run({ pages: [page] })).status).toBe(401);
    expect(mocks.parse).not.toHaveBeenCalled();
  });

  it("is off without a key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect((await run({ pages: [page] })).status).toBe(503);
  });

  it.each([null, {}, { pages: [] }, { pages: Array(6).fill(page) }, { pages: ["not an image"] }, { pages: ["R0lGODlh"] }])(
    "turns away %j without counting it",
    async (body) => {
      expect((await run(body)).status).toBe(400);
      expect(mocks.isRateLimited).not.toHaveBeenCalled();
    }
  );

  it.each(["scan:u1", "scan-ip:1.2.3.4", "scan-everyone"])("doesn't call Claude once %s is at its limit", async (full) => {
    mocks.isRateLimited.mockImplementation(async (key: string) => key === full);
    expect((await run({ pages: [page] })).status).toBe(429);
    expect(mocks.parse).not.toHaveBeenCalled();
  });

  it("doesn't use up everyone's limit for someone over their own", async () => {
    mocks.isRateLimited.mockImplementation(async (key: string) => key === "scan:u1");
    await run({ pages: [page] });
    expect(mocks.isRateLimited).toHaveBeenCalledTimes(1);
  });

  it("answers 422 when there's no recipe", async () => {
    mocks.parse.mockResolvedValue({ stop_reason: "end_turn", parsed_output: { ...reading, ingredients: [], steps: [] } });
    expect((await run({ pages: [page] })).status).toBe(422);
  });

  it.each(["refusal", "max_tokens", "schema_enforcement_failed"])("doesn't use a reply that ended with %s", async (stop_reason) => {
    mocks.parse.mockResolvedValue({ stop_reason, parsed_output: reading });
    expect((await run({ pages: [page] })).status).toBe(502);
  });

  it("answers 502 when Claude can't be reached", async () => {
    mocks.parse.mockRejectedValue(new Error("Connection error."));
    expect((await run({ pages: [page] })).status).toBe(502);
  });
});
