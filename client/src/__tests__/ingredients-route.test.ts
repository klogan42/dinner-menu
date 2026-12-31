import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/session", () => ({ requireUserId: async () => ({ userId: "u1" }) }));

import { POST } from "@/app/api/ingredients/parse/route";

const post = (body: unknown) =>
  POST(new NextRequest("http://localhost/api", { method: "POST", body: JSON.stringify(body) }));

describe("POST /api/ingredients/parse", () => {
  it("splits lines into amount, unit and name", async () => {
    expect(await (await post({ text: "2 cups rice\n\nsalt" })).json()).toEqual([
      { name: "rice", amount: "2", unit: "cups" },
      { name: "salt", amount: "", unit: "" },
    ]);
    expect(await (await post({ text: "" })).json()).toEqual([]);
  });

  it("rejects anything but text", async () => {
    expect((await post({ text: 5 })).status).toBe(400);
  });
});
