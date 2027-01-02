import { describe, it, expect } from "vitest";
import {
  EMPTY_SHOPPING, aisleFor, applyShoppingAction, buildShoppingList, customKey, shoppingListFor, shoppingListText,
} from "@/lib/shopping";

const recipe = (...ingredients: [string, string, string][]) => ({
  ingredients: ingredients.map(([name, amount, unit]) => ({ name, amount, unit })),
});
const amounts = (...recipes: ReturnType<typeof recipe>[]) =>
  Object.fromEntries(buildShoppingList(recipes).map((i) => [i.name, i.amount]));

describe("buildShoppingList", () => {
  it("adds up matching units, however they're written", () => {
    expect(
      amounts(
        recipe(["Onion", "1", ""], ["Milk", "1/2", "cup"], ["Oil", "1", "T"]),
        recipe(["onions", "2", ""], ["milk", "1", "Cups"], ["oil", "2", "tablespoons"])
      )
    ).toEqual({ Onion: "3", Milk: "1 1/2 cups", Oil: "3 tbsp" });
  });

  it("ignores how an ingredient is prepared", () => {
    expect(amounts(recipe(["onion, diced", "1", ""], ["Onion (red)", "2", ""]))).toEqual({ onion: "3" });
  });

  it("keeps units that differ and amounts that aren't numbers", () => {
    expect(
      amounts(
        recipe(["Butter", "1", "cup"], ["Salt", "a pinch", ""], ["Garlic", "2-3", "cloves"], ["Parsley", "", ""]),
        recipe(["butter", "2", "tbsp"], ["salt", "a pinch", ""])
      )
    ).toEqual({ Butter: "1 cup + 2 tbsp", Salt: "a pinch", Garlic: "2-3 cloves", Parsley: "" });
  });

  it("includes typed-in items, and groups the text by aisle", () => {
    const items = buildShoppingList([recipe(["Milk", "1", "cup"])], [{ id: "1", name: "Paper towels" }, { id: "2", name: "Apples" }]);
    expect(shoppingListText(items)).toBe("Produce\n- Apples\n\nDairy & Eggs\n- Milk: 1 cup\n\nOther\n- Paper towels");
  });
});

describe("shoppingListFor", () => {
  const MON = "2026-03-02", TUE = "2026-03-03", WED = "2026-03-04", THU = "2026-03-05";
  const meal = (date: string, amount: string, unit = "lb", name = "ground beef") => ({ date, ...recipe([name, amount, unit]) });
  const list = (days: ReturnType<typeof meal>[], today: string, checked: string[] = []) =>
    shoppingListFor(days, today, { checked, items: [] });
  /** Ticks everything on the list, as on `today`. */
  const buy = (days: ReturnType<typeof meal>[], today: string) => list(days, today).map((i) => i.key);

  it("keeps an item ticked as its meals pass", () => {
    const days = [meal(MON, "1"), meal(WED, "2")];
    const ticks = buy(days, MON);
    expect(list(days, MON, ticks)).toMatchObject([{ amount: "3 lb", checked: true }]);
    expect(list(days, TUE, ticks)).toMatchObject([{ amount: "2 lb", checked: true }]);
  });

  it("keeps it ticked when a meal is taken off", () => {
    const ticks = buy([meal(MON, "1"), meal(WED, "2")], MON);
    expect(list([meal(WED, "2")], MON, ticks)).toMatchObject([{ checked: true }]);
  });

  it("brings it back when more is needed", () => {
    const ticks = buy([meal(MON, "1")], MON);
    expect(list([meal(MON, "1"), meal(WED, "2")], MON, ticks)).toMatchObject([{ amount: "3 lb", checked: false }]);
  });

  it("doesn't count food that has been cooked since", () => {
    const days = [meal(MON, "1"), meal(WED, "2")];
    const ticks = buy(days, MON);
    // 3 lb was bought and 1 lb is gone, so 3 lb isn't covered even though the quantity matches
    expect(list([...days, meal(THU, "1")], TUE, ticks)).toMatchObject([{ amount: "3 lb", checked: false }]);
  });

  it("compares fractions, units and amounts that aren't numbers", () => {
    const days = [meal(MON, "1/2", "cup", "milk"), meal(WED, "1", "cup", "milk"), meal(WED, "a pinch", "", "salt")];
    const ticks = buy(days, MON);
    expect(ticks).toContain(`milk|1 1/2 cups|${MON}`);
    expect(list(days, TUE, ticks).every((i) => i.checked)).toBe(true);
    expect(list([...days, meal(THU, "2", "tbsp", "milk")], TUE, ticks).find((i) => i.name === "milk")?.checked).toBe(false);
    expect(list([meal(WED, "1", "tsp", "salt")], TUE, ticks)).toMatchObject([{ checked: false }]);
  });

  it("ignores a tick that counts from before the meals it's given", () => {
    const ticks = (date: string) => [`ground beef|9 lb|${date}`];
    expect(list([meal(MON, "1")], MON, ticks("2026-02-23"))).toMatchObject([{ checked: true }]);
    expect(list([meal(MON, "1")], MON, ticks("2026-02-22"))).toMatchObject([{ checked: false }]);
  });

  it("still honors ticks saved without a date, and doesn't mix up similar names", () => {
    expect(list([meal(MON, "1")], MON, ["ground beef|1 lb"])).toMatchObject([{ checked: true }]);
    expect(list([meal(MON, "1")], MON, ["ground beef|2 lb"])).toMatchObject([{ checked: false }]);
    expect(list([meal(MON, "1", "lb", "beef")], MON, [`beef stock|9 lb|${MON}`])).toMatchObject([{ checked: false }]);
  });

  it("unticks an item whatever quantity it was ticked at", () => {
    const state = { checked: [`egg|4|${MON}`, `eggplant|1|${MON}`], items: [] };
    expect(applyShoppingAction(state, { type: "check", key: `egg|2|${TUE}`, checked: false }).checked).toEqual([`eggplant|1|${MON}`]);
  });
});

describe("aisleFor", () => {
  it.each([
    ["Red Onions", "Produce"],
    ["bell peppers", "Produce"],
    ["Pepper", "Pantry"],
    ["salt and pepper", "Pantry"],
    ["ground black pepper", "Pantry"],
    ["Chicken broth", "Pantry"],
    ["chicken thighs", "Meat & Seafood"],
    ["peanut butter", "Pantry"],
    ["unsalted butter", "Dairy & Eggs"],
    ["eggplant", "Produce"],
    ["Eggs", "Dairy & Eggs"],
    ["corn tortillas", "Bakery"],
    ["frozen peas", "Frozen"],
    ["blueberries", "Produce"],
    ["tomato sauce", "Pantry"],
    ["foil", "Other"],
  ])("puts %s in %s", (name, aisle) => expect(aisleFor(name)).toBe(aisle));
});

describe("applyShoppingAction", () => {
  it("ticks, unticks, adds and removes", () => {
    let state = applyShoppingAction(EMPTY_SHOPPING, { type: "add", id: "1", name: "Foil" });
    state = applyShoppingAction(state, { type: "check", key: customKey("1"), checked: true });
    expect(state).toEqual({ checked: ["custom:1"], items: [{ id: "1", name: "Foil" }] });
    expect(applyShoppingAction(state, { type: "check", key: customKey("1"), checked: false }).checked).toEqual([]);
    expect(applyShoppingAction(state, { type: "remove", id: "1" })).toEqual(EMPTY_SHOPPING);
  });

  it("starting over keeps typed-in items that weren't bought", () => {
    const state = { checked: ["egg|2", "custom:1"], items: [{ id: "1", name: "Foil" }, { id: "2", name: "Soap" }] };
    expect(applyShoppingAction(state, { type: "reset" })).toEqual({ checked: [], items: [{ id: "2", name: "Soap" }] });
  });
});
