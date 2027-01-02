import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

const { loadMeals, getShoppingState } = vi.hoisted(() => ({ loadMeals: vi.fn(), getShoppingState: vi.fn() }));
vi.mock("@/lib/mongodb", () => ({ connectDB: vi.fn() }));
vi.mock("@/lib/session", () => ({ requirePlanId: async () => ({ userId: "someone", planId: "u1" }) }));
vi.mock("@/lib/plan", () => ({ loadMeals }));
vi.mock("@/lib/shopping-store", () => ({ getShoppingState }));

import { GET } from "@/app/api/plan/route";

const beef = (amount: string) => ({ recipe: { ingredients: [{ name: "Beef", amount, unit: "lb" }] } });
const plan = async (from: string) =>
  (await GET(new NextRequest(`http://localhost/api/plan?from=${from}&days=7`))).json();

describe("GET /api/plan", () => {
  it("keeps an item ticked the day after a meal that used some of it", async () => {
    loadMeals.mockResolvedValue(new Map([["2026-03-02", beef("1")], ["2026-03-04", beef("2")]]));
    getShoppingState.mockResolvedValue({ checked: [], items: [] });
    const monday = await plan("2026-03-02");
    expect(monday.shopping[0].items).toMatchObject([{ amount: "3 lb", checked: false }]);

    getShoppingState.mockResolvedValue({ checked: [monday.shopping[0].items[0].key], items: [] });
    const tuesday = await plan("2026-03-03");
    expect(tuesday.shopping[0].items).toMatchObject([{ amount: "2 lb", checked: true }]);
    // Earlier meals are loaded for the ticks, but aren't part of the answer
    expect(loadMeals.mock.lastCall![1]).toHaveLength(14);
    expect(tuesday.days.map((d: { date: string }) => d.date)).toEqual(
      ["03", "04", "05", "06", "07", "08", "09"].map((day) => `2026-03-${day}`)
    );
  });
});
