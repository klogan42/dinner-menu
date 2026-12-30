import { describe, it, expect } from "vitest";
import { pickMeals, sortForPicking } from "@/lib/randomize";

const recipe = (id: string, extra = {}) => ({ id, isFavorite: false, ...extra });
const today = "2026-03-10";
const week = ["2026-03-10", "2026-03-11", "2026-03-12"];
const ids = (picks: { recipeId: string }[]) => picks.map((p) => p.recipeId);

describe("pickMeals", () => {
  it("never picks Eat Out or Leftovers, and does nothing without recipes", () => {
    const system = [recipe("out", { isEatOut: true }), recipe("left", { isLeftovers: true })];
    expect(pickMeals(system, { dates: week, today, cooked: {} })).toEqual([]);
    expect(ids(pickMeals([...system, recipe("a")], { dates: week, today, cooked: {} }))).toEqual(["a", "a", "a"]);
  });

  it("uses each recipe once before repeating", () => {
    const picks = ids(pickMeals(["a", "b", "c"].map((id) => recipe(id)), { dates: week, today, cooked: {} }));
    expect([...picks].sort()).toEqual(["a", "b", "c"]);
  });

  it("prefers fresh meals, then the least recent, then avoided ones", () => {
    const recipes = ["avoided", "yesterday", "lastWeek", "fresh"].map((id) => recipe(id));
    const cooked = { yesterday: ["2026-03-09"], lastWeek: ["2026-03-02"], fresh: ["2026-02-01"] };
    const dates = [...week, "2026-03-13"];
    expect(ids(pickMeals(recipes, { dates, today, cooked, avoid: ["avoided"] }))).toEqual([
      "fresh", "lastWeek", "yesterday", "avoided",
    ]);
  });

  it("counts meals planned nearby as recent, but not the ones being replaced", () => {
    const recipes = [recipe("planned"), recipe("replaced")];
    const cooked = { planned: ["2026-03-15"], replaced: ["2026-03-11"] };
    expect(ids(pickMeals(recipes, { dates: week, today, cooked }))[0]).toBe("replaced");
  });

  it("picks favorites about three times as often", () => {
    const recipes = [recipe("plain"), recipe("favorite", { isFavorite: true })];
    let i = 0;
    const random = () => (i++ % 100) / 100; // evenly spread
    const first = Array.from({ length: 50 }, () => ids(pickMeals(recipes, { dates: [today], today, cooked: {}, random }))[0]);
    const favorites = first.filter((id) => id === "favorite").length;
    expect(favorites).toBeGreaterThan(30);
    expect(favorites).toBeLessThan(45);
  });
});

it("sortForPicking puts favorites first and recent meals last", () => {
  const recipes = [
    recipe("recent", { isFavorite: true }), recipe("out", { isEatOut: true }), recipe("plain"), recipe("favorite", { isFavorite: true }),
  ].map((r) => ({ ...r, title: r.id }));
  expect(sortForPicking(recipes, { recent: ["2026-03-08"], out: ["2026-03-08"] }, today).map((r) => r.id)).toEqual([
    "favorite", "plain", "out", "recent",
  ]);
});
