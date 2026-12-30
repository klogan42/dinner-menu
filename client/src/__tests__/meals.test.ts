import { describe, it, expect } from "vitest";
import {
  dateKeyDaysAgo,
  dateKeyInTimeZone,
  isRealRecipe,
  nextSevenDateKeys,
  monthsOf,
  plannerDays,
  restoreChange,
  tagsInUse,
} from "@/lib/meals";

const eatOut = { id: "out", isEatOut: true };
const leftovers = { id: "left", isLeftovers: true };
const tacos = { id: "tacos", isEatOut: false };

describe("system recipes", () => {
  it("are not real recipes, so a new account still counts as empty", () => {
    expect([eatOut, leftovers].filter(isRealRecipe)).toEqual([]);
    expect(isRealRecipe(tacos)).toBe(true);
  });
});

describe("tagsInUse", () => {
  it("lists the user's own tags once each, without the system ones", () => {
    const recipes = [
      { tags: ["vegan", "quick"] },
      { tags: ["quick"] },
      { tags: ["eat out"], isEatOut: true },
    ];
    expect(tagsInUse(recipes)).toEqual(["quick", "vegan"]);
  });
});

describe("plannerDays", () => {
  it("shows Sunday to yesterday, then seven days from today", () => {
    const { past, current } = plannerDays(new Date(2026, 2, 4, 23, 30)); // a Wednesday
    expect(past.map((d) => d.dateKey)).toEqual(["2026-03-01", "2026-03-02", "2026-03-03"]);
    expect(current.map((d) => d.dateKey)).toEqual(nextSevenDateKeys(new Date(2026, 2, 4)));
    expect(current.map((d) => d.isToday)).toEqual([true, false, false, false, false, false, false]);
  });

  it("has no earlier days on a Sunday", () => {
    expect(plannerDays(new Date(2026, 2, 1)).past).toEqual([]);
  });
});

it("monthsOf lists each month once", () => {
  expect(monthsOf(["2026-12-31", "2026-12-30", "2027-01-01"])).toEqual([
    { year: 2026, month: 12 },
    { year: 2027, month: 1 },
  ]);
});

describe("restoreChange", () => {
  it("clears a day that was empty and spells out one that wasn't", () => {
    expect(restoreChange("d", undefined)).toEqual({ date: "d", recipeId: null });
    expect(restoreChange("d", { recipeId: "r", restaurantId: "s" })).toEqual({
      date: "d", recipeId: "r", restaurantId: "s", leftoversOfId: null, locked: false,
    });
  });
});

describe("date keys", () => {
  it("covers seven days across a month and year boundary", () => {
    const keys = nextSevenDateKeys(new Date(2026, 11, 29));
    expect(keys[0]).toBe("2026-12-29");
    expect(keys[6]).toBe("2027-01-04");
  });

  it("counts back using the local date, even late in the evening", () => {
    expect(dateKeyDaysAgo(30, new Date(2026, 2, 31, 23, 30))).toBe("2026-03-01");
  });

  it("gives the date in the requested time zone", () => {
    const now = new Date("2026-03-15T02:00:00Z");
    expect(dateKeyInTimeZone("America/Chicago", now)).toBe("2026-03-14");
    expect(dateKeyInTimeZone("Asia/Tokyo", now)).toBe("2026-03-15");
    expect(() => dateKeyInTimeZone("Not/AZone", now)).toThrow(RangeError);
  });
});
