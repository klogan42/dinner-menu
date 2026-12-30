import { describe, it, expect } from "vitest";
import {
  EMPTY_SHOPPING, aisleFor, applyShoppingAction, buildShoppingList, customKey, shoppingListText,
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

  it("gives an item a new key when its quantity changes, so its tick goes away", () => {
    const once = buildShoppingList([recipe(["Egg", "2", ""])])[0];
    const twice = buildShoppingList([recipe(["Egg", "2", ""]), recipe(["Eggs", "2", ""])])[0];
    expect(twice.amount).toBe("4");
    expect(twice.key).not.toBe(once.key);
  });

  it("includes typed-in items, and groups the text by aisle", () => {
    const items = buildShoppingList([recipe(["Milk", "1", "cup"])], [{ id: "1", name: "Paper towels" }, { id: "2", name: "Apples" }]);
    expect(shoppingListText(items)).toBe("Produce\n- Apples\n\nDairy & Eggs\n- Milk: 1 cup\n\nOther\n- Paper towels");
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
