import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const list = vi.hoisted(() => ({ findOne: vi.fn(), updateOne: vi.fn() }));
vi.mock("@/lib/mongodb", () => ({ connectDB: vi.fn() }));
vi.mock("@/lib/session", () => ({ requirePlanId: async () => ({ userId: "someone", planId: "u1" }) }));
vi.mock("@/models/ShoppingList", () => ({ ShoppingList: list }));

import { GET, PATCH } from "@/app/api/shopping-list/route";

const patch = (body: unknown) =>
  PATCH(new NextRequest("http://localhost/api", { method: "PATCH", body: JSON.stringify(body) }));
const stored = (value: unknown) => list.findOne.mockReturnValue({ lean: async () => value });
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

beforeEach(() => vi.resetAllMocks());

describe("GET /api/shopping-list", () => {
  it("is empty for a new user", async () => {
    stored(null);
    expect(await (await GET()).json()).toEqual({ checked: [], items: [] });
  });

  it("drops last week's ticks and the typed-in items bought then", async () => {
    stored({
      checked: [{ key: "egg|2", at: daysAgo(8) }, { key: "custom:old", at: daysAgo(8) }, { key: "milk|1", at: daysAgo(1) }],
      items: [{ id: "old", name: "Foil" }, { id: "new", name: "Soap" }],
    });
    expect(await (await GET()).json()).toEqual({ checked: ["milk|1"], items: [{ id: "new", name: "Soap" }] });
  });
});

describe("PATCH /api/shopping-list", () => {
  it("starting over removes only typed-in items that were ticked", async () => {
    stored({ checked: [{ key: "custom:1", at: daysAgo(0) }, { key: "egg|2", at: daysAgo(0) }], items: [] });
    expect((await patch({ type: "reset" })).status).toBe(204);
    expect(list.updateOne).toHaveBeenCalledWith({ userId: "u1" }, { $set: { checked: [] }, $pull: { items: { id: { $in: ["1"] } } } });
  });

  it("unticks an item whatever quantity it was ticked at", async () => {
    await patch({ type: "check", key: "half (and) half|1 cup|2026-03-02", checked: false });
    const key = { $regex: "^half \\(and\\) half\\|" };
    expect(list.updateOne.mock.calls).toEqual([[{ userId: "u1" }, { $pull: { checked: { key } } }]]);
    await patch({ type: "check", key: "custom:1", checked: false });
    expect(list.updateOne).toHaveBeenLastCalledWith({ userId: "u1" }, { $pull: { checked: { key: "custom:1" } } });
  });

  it("rejects unknown actions and blank items", async () => {
    expect((await patch({ type: "drop" })).status).toBe(400);
    expect((await patch({ type: "add", id: "1", name: "  " })).status).toBe(400);
    expect(list.updateOne).not.toHaveBeenCalled();
  });
});
