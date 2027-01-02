import { formatAmount, parseAmount } from "./amounts";
import { dateKeyDaysAgo } from "./meals";
import type { Ingredient } from "./types";

export const AISLES = [
  "Produce",
  "Meat & Seafood",
  "Dairy & Eggs",
  "Bakery",
  "Pantry",
  "Frozen",
  "Other",
] as const;
export type Aisle = (typeof AISLES)[number];

export interface ShoppingItem {
  /** The name, quantity and first day counted, so a tick says how much was bought and for when. See shoppingListFor. */
  key: string;
  name: string;
  amount: string;
  aisle: Aisle;
  /** Set for items the user typed in. */
  customId?: string;
}

/** What the server stores: ticks and typed-in items. The rest comes from the meal plan. */
export interface ShoppingState {
  checked: string[];
  items: { id: string; name: string }[];
}

export type ShoppingAction =
  | { type: "check"; key: string; checked: boolean }
  | { type: "add"; id: string; name: string }
  | { type: "remove"; id: string }
  | { type: "reset" };

export const EMPTY_SHOPPING: ShoppingState = { checked: [], items: [] };
export const customKey = (id: string) => `custom:${id}`;
/** What every key for the same planned item starts with, or null for typed-in items. */
export const itemPrefix = (key: string) =>
  key.startsWith(customKey("")) || !key.includes("|") ? null : key.slice(0, key.indexOf("|") + 1);

/** An item has one tick at a time, whatever quantity it was for. */
function withoutTick(checked: string[], key: string) {
  const prefix = itemPrefix(key);
  return checked.filter((other) => other !== key && !(prefix && other.startsWith(prefix)));
}

export function applyShoppingAction(state: ShoppingState, action: ShoppingAction): ShoppingState {
  switch (action.type) {
    case "check": {
      const others = withoutTick(state.checked, action.key);
      return { ...state, checked: action.checked ? [...others, action.key] : others };
    }
    case "add":
      return {
        ...state,
        items: [...state.items.filter((item) => item.id !== action.id), { id: action.id, name: action.name }],
      };
    case "remove":
      return {
        checked: state.checked.filter((key) => key !== customKey(action.id)),
        items: state.items.filter((item) => item.id !== action.id),
      };
    case "reset":
      return { checked: [], items: state.items.filter((item) => !state.checked.includes(customKey(item.id))) };
  }
}

// First match wins, so phrases like "chicken broth" and "peanut butter" come before "chicken" and "butter".
const AISLE_WORDS: [Aisle, string[]][] = [
  ["Frozen", ["frozen", "ice cream"]],
  ["Pantry", [
    "salt", "broth", "stock", "bouillon", "canned", "sauce", "paste", "salsa", "soup", "powder", "dried", "peanut butter",
    "almond butter", "coconut milk", "condensed milk", "evaporated milk", "vinegar", "oil", "black pepper",
    "white pepper", "ground pepper", "cayenne", "pepper flake", "peppercorn", "cornstarch", "corn starch",
    "breadcrumb", "bread crumb", "cracker", "chickpea", "ketchup", "mustard", "mayo", "mayonnaise", "jam",
    "tomato puree", "crushed tomato", "diced tomato",
  ]],
  ["Bakery", ["bread", "bun", "roll", "tortilla", "bagel", "pita", "naan", "baguette", "taco shell", "pizza dough"]],
  ["Produce", [
    "onion", "garlic", "shallot", "scallion", "leek", "tomato", "potato", "carrot", "celery", "lettuce", "spinach",
    "kale", "cabbage", "broccoli", "cauliflower", "zucchini", "squash", "pumpkin", "cucumber", "eggplant", "pepper",
    "jalapeno", "jalapeño", "chili", "mushroom", "corn", "pea", "green bean", "asparagus", "avocado", "ginger",
    "cilantro", "parsley", "basil", "mint", "dill", "rosemary", "thyme", "lemon", "lime", "orange", "apple", "banana",
    "berry", "strawberry", "blueberry", "grape", "mango", "pineapple", "peach", "pear", "salad", "arugula", "radish",
    "beet", "sprout", "herb",
  ]],
  ["Meat & Seafood", [
    "chicken", "beef", "steak", "pork", "bacon", "ham", "sausage", "turkey", "lamb", "meat", "meatball", "salami",
    "pepperoni", "prosciutto", "chorizo", "hot dog", "fish", "salmon", "tuna", "cod", "tilapia", "shrimp", "prawn",
    "crab", "scallop",
  ]],
  ["Dairy & Eggs", [
    "milk", "butter", "cheese", "cheddar", "mozzarella", "parmesan", "feta", "ricotta", "cream", "yogurt", "egg",
    "half and half", "buttermilk", "tofu",
  ]],
  ["Pantry", [
    "flour", "sugar", "rice", "pasta", "spaghetti", "noodle", "macaroni", "penne", "lasagna", "bean", "lentil",
    "oat", "honey", "syrup", "vanilla", "yeast", "baking soda", "cocoa", "chocolate", "nut", "almond", "walnut",
    "pecan", "raisin", "spice", "seasoning", "cumin", "paprika", "oregano", "cinnamon", "nutmeg", "turmeric", "curry",
    "bay leaf", "quinoa", "couscous", "cereal", "olive", "pickle", "caper", "wine", "sesame seed",
  ]],
];

/** Rough singular, used only to match "onions" with "onion". */
function singular(word: string) {
  if (/(ss|us|is)$/.test(word) || word.length < 4) return word;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.endsWith("oes") || word.endsWith("shes") || word.endsWith("ches")) return word.slice(0, -2);
  return word.replace(/s$/, "");
}

/** The part you'd shop for: "onion, diced" and "onion (red)" are both "onion". */
function shortName(name: string) {
  return name.replace(/\(.*\)|,.*$/g, " ").replace(/\s+/g, " ").trim() || name.trim();
}

function normalizeName(name: string) {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").map(singular).join(" ");
}

export function aisleFor(name: string): Aisle {
  const normalized = normalizeName(name);
  if (normalized === "pepper") return "Pantry"; // on its own it's the spice, not the vegetable
  const padded = ` ${normalized} `;
  return AISLE_WORDS.find(([, words]) => words.some((word) => padded.includes(` ${word} `)))?.[0] ?? "Other";
}

// [one, many, other spellings]
const UNITS: [string, string, string[]][] = [
  ["tsp", "tsp", ["teaspoon", "t"]],
  ["tbsp", "tbsp", ["tablespoon", "tbs", "tbl"]],
  ["cup", "cups", ["c"]],
  ["oz", "oz", ["ounce"]],
  ["lb", "lb", ["pound"]],
  ["g", "g", ["gram", "gm"]],
  ["kg", "kg", ["kilogram"]],
  ["ml", "ml", ["milliliter", "millilitre"]],
  ["l", "l", ["liter", "litre"]],
  ["clove", "cloves", []],
  ["can", "cans", []],
  ["slice", "slices", []],
  ["package", "packages", ["pkg", "pack", "packet"]],
  ["bunch", "bunches", []],
  ["head", "heads", []],
  ["jar", "jars", []],
  ["stick", "sticks", []],
];

/** Whether a word is a unit of measure we recognize, in any spelling. */
export function isKnownUnit(word: string) {
  return UNITS.some(([key]) => key === normalizeUnit(word).key);
}

function normalizeUnit(unit: string): { key: string; one: string; many: string } {
  const text = unit.trim().replace(/\.$/, "");
  // By convention a capital T is a tablespoon and a small t a teaspoon
  if (text === "T") return normalizeUnit("tbsp");
  const lower = text.toLowerCase();
  const known = UNITS.find(([one, many, others]) =>
    [one, many, ...others, ...others.map((o) => `${o}s`), `${one}s`].includes(lower)
  );
  if (known) return { key: known[0], one: known[0], many: known[1] };
  return { key: singular(lower), one: text, many: text };
}

const MAX_KEY = 500; // as validations.ts allows
const DATE_LENGTH = "|2026-03-01".length;

/** Adds up what the planned recipes need. Units that differ are listed side by side, e.g. "1 cup + 2 tbsp". */
export function buildShoppingList(
  recipes: { ingredients: Ingredient[] }[],
  custom: ShoppingState["items"] = []
): ShoppingItem[] {
  type Total = { value: number; one: string; many: string };
  const byName = new Map<string, { name: string; totals: Map<string, Total>; notes: Set<string> }>();

  for (const { name: fullName, amount, unit } of recipes.flatMap((r) => r.ingredients)) {
    const name = shortName(fullName);
    const nameKey = normalizeName(name);
    if (!nameKey) continue;
    if (!byName.has(nameKey)) byName.set(nameKey, { name, totals: new Map(), notes: new Set() });
    const { totals, notes } = byName.get(nameKey)!;

    const value = parseAmount(amount);
    if (value === null) {
      const note = `${amount} ${unit}`.trim(); // "a pinch" or "2-3 cloves" can't be added up
      if (note) notes.add(note);
      continue;
    }
    const { key, one, many } = normalizeUnit(unit);
    const total = totals.get(key) ?? { value: 0, one, many };
    totals.set(key, { ...total, value: total.value + value });
  }

  const planned = [...byName].map(([nameKey, { name, totals, notes }]): ShoppingItem => {
    const sums = [...totals.values()].map((t) => `${formatAmount(t.value)} ${t.value > 1 ? t.many : t.one}`.trim());
    const amount = [...sums, ...notes].join(" + ");
    return { key: `${nameKey}|${amount}`.slice(0, MAX_KEY - DATE_LENGTH), name, amount, aisle: aisleFor(name) };
  });
  const typed = custom.map(({ id, name }): ShoppingItem => ({
    key: customKey(id), name, amount: "", aisle: aisleFor(name), customId: id,
  }));
  return [...planned, ...typed].sort((a, b) => a.name.localeCompare(b.name));
}

/** How far back meals are needed to tell what a tick still covers. Ticks last as long. */
export const TICK_DAYS = 7;

/** Reads "1 1/2 cups + a pinch" back into a number for each unit, and the text that isn't a number. */
function readQuantity(amount: string) {
  const totals = new Map<string, number>();
  const notes = new Set<string>();
  for (const part of amount.split(" + ").filter(Boolean)) {
    const [, number, unit = ""] = part.match(/^(\d+(?: \d+\/\d+|\/\d+|\.\d+)?)(?: (.*))?$/) ?? [];
    const value = number ? parseAmount(number) : null;
    if (value === null) notes.add(part);
    else totals.set(normalizeUnit(unit).key, value);
  }
  return { totals, notes };
}

function covers(bought: string, needed: string) {
  const have = readQuantity(bought);
  const need = readQuantity(needed);
  return (
    [...need.totals].every(([unit, value]) => (have.totals.get(unit) ?? 0) >= value - 0.001) &&
    [...need.notes].every((note) => have.notes.has(note))
  );
}

export interface ShoppingDay {
  date: string;
  ingredients: Ingredient[];
}

/**
 * The shopping list from today on, with what's been bought ticked. `days` also needs the TICK_DAYS before
 * today: food cooked since a tick is used up, so a tick covers an item only if it was enough for every meal
 * from the day it counted from. Meals passing keep the tick, and needing more takes it away.
 */
export function shoppingListFor(days: ShoppingDay[], today: string, state: ShoppingState) {
  // A tick made offline from an old list can count from before the meals in `days`, so it proves nothing
  const earliest = dateKeyDaysAgo(TICK_DAYS, new Date(`${today}T00:00`));
  const neededSince = new Map<string, Map<string, string>>();
  const amountSince = (date: string, prefix: string) => {
    if (!neededSince.has(date)) {
      const items = buildShoppingList(days.filter((day) => day.date >= date));
      neededSince.set(date, new Map(items.map((item) => [itemPrefix(item.key)!, item.amount])));
    }
    return neededSince.get(date)!.get(prefix) ?? "";
  };

  const isBought = (key: string, undatedKey: string) => {
    const prefix = itemPrefix(key);
    return state.checked.some((tick) => {
      // Ticks saved before keys had a date count only for the same quantity
      if (tick === key || tick === undatedKey) return true;
      if (!prefix || !tick.startsWith(prefix)) return false;
      const [, bought, date] = tick.slice(prefix.length).match(/^(.*)\|(\d{4}-\d{2}-\d{2})$/) ?? [];
      return date !== undefined && date >= earliest && date <= today && covers(bought, amountSince(date, prefix));
    });
  };

  return buildShoppingList(days.filter((day) => day.date >= today), state.items).map((item) => {
    const key = item.customId ? item.key : `${item.key}|${today}`;
    return { ...item, key, checked: isBought(key, item.key) };
  });
}

export function groupByAisle<T extends ShoppingItem>(items: T[]) {
  return AISLES.map((aisle) => ({ aisle, items: items.filter((item) => item.aisle === aisle) })).filter(
    (group) => group.items.length > 0
  );
}

export function shoppingListText(items: ShoppingItem[]) {
  return groupByAisle(items)
    .map(({ aisle, items }) =>
      [aisle, ...items.map((item) => `- ${item.name}${item.amount ? `: ${item.amount}` : ""}`)].join("\n")
    )
    .join("\n\n");
}
