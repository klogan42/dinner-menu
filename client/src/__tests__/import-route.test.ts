import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/session", () => ({ requireUserId: async () => ({ userId: "u1" }) }));
vi.mock("@/lib/rate-limit", () => ({ isRateLimited: async () => false }));
const fetchPage = vi.hoisted(() => vi.fn());
vi.mock("@/lib/fetch-page", () => ({ fetchPage }));

import { POST } from "@/app/api/recipes/import/route";

const url = "https://example.com/chili";
const html = `<script type="application/ld+json">{"@type":"Recipe","name":"Chili","recipeIngredient":["2 cups beans"]}</script>`;
const run = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/recipes/import", { method: "POST", body: JSON.stringify(body) }));

describe("POST /api/recipes/import", () => {
  beforeEach(() => {
    fetchPage.mockReset();
  });

  it("opens the page itself", async () => {
    fetchPage.mockResolvedValue({ html, url });
    expect(await (await run({ url })).json()).toMatchObject({ title: "Chili", sourceUrl: url });
  });

  it("uses the page the iPhone app opened, without fetching it again", async () => {
    const res = await run({ url, html });
    expect(await res.json()).toMatchObject({ title: "Chili", ingredients: [{ amount: "2", unit: "cups", name: "beans" }] });
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it("answers 422 when a site turns it away, which tells the app to open the page", async () => {
    fetchPage.mockRejectedValue(new Error("Page answered 403"));
    expect((await run({ url })).status).toBe(422);
  });

  it("only takes web addresses", async () => {
    expect((await run({ url: "javascript:alert(1)", html })).status).toBe(400);
  });
});
