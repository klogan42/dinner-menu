import { isRealRecipe } from "./meals";
import type { Recipe } from "./types";

const RECENT_DAYS = 14;
const FAVORITE_WEIGHT = 3;

type Candidate = Pick<Recipe, "id" | "isFavorite" | "isEatOut" | "isLeftovers">;

interface PickOptions {
  /** Dates to fill. Meals already on them don't count as recent, since they're being replaced. */
  dates: string[];
  today: string;
  /** Dates each recipe is eaten on, past and planned. */
  cooked: Record<string, string[]>;
  /** Recipes to use only when nothing else is left. */
  avoid?: string[];
  random?: () => number;
}

function daysBetween(a: string, b: string) {
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
}

/** Best choices first: favorites, then other recipes, with recently eaten ones last. */
export function sortForPicking<T extends Candidate & { title: string }>(
  recipes: T[],
  cooked: Record<string, string[]>,
  today: string
): T[] {
  const rank = (recipe: T) => {
    if (!isRealRecipe(recipe)) return 2;
    const recent = cooked[recipe.id]?.some((date) => daysBetween(date, today) <= RECENT_DAYS);
    return recent ? 3 : recipe.isFavorite ? 0 : 1;
  };
  return [...recipes].sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
}

/** Draws every item once, in random order, with heavier items tending to come first. */
function weightedShuffle<T>(items: T[], weight: (item: T) => number, random: () => number) {
  const pool = [...items];
  const result: T[] = [];
  while (pool.length > 0) {
    let roll = random() * pool.reduce((sum, item) => sum + weight(item), 0);
    let index = pool.findIndex((item) => (roll -= weight(item)) < 0);
    if (index === -1) index = pool.length - 1;
    result.push(...pool.splice(index, 1));
  }
  return result;
}

/**
 * Picks a recipe for every date: favorites come up more often, and meals eaten or planned within
 * two weeks are used only when nothing fresher is left. Repeats once every recipe is used.
 */
export function pickMeals(
  recipes: Candidate[],
  { dates, today, cooked, avoid = [], random = Math.random }: PickOptions
): { date: string; recipeId: string }[] {
  const real = recipes.filter(isRealRecipe);
  if (real.length === 0) return [];

  const replaced = new Set(dates);
  const avoided = new Set(avoid);
  const distance = (id: string) => {
    if (avoided.has(id)) return -1;
    const others = (cooked[id] ?? []).filter((date) => !replaced.has(date));
    return Math.min(Infinity, ...others.map((date) => daysBetween(date, today)));
  };

  const ranked = real.map((recipe) => ({ recipe, distance: distance(recipe.id) }));
  const fresh = ranked.filter((r) => r.distance > RECENT_DAYS);
  const stale = ranked.filter((r) => r.distance <= RECENT_DAYS).sort((a, b) => b.distance - a.distance);
  const order = [
    ...weightedShuffle(fresh, (r) => (r.recipe.isFavorite ? FAVORITE_WEIGHT : 1), random),
    ...stale,
  ];
  return dates.map((date, i) => ({ date, recipeId: order[i % order.length].recipe.id }));
}
