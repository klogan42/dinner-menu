import { MealHistory } from "@/models/MealHistory";
import { Recipe } from "@/models/Recipe";
import { Restaurant } from "@/models/Restaurant";
import { isValidId } from "@/lib/session";
import type { Recipe as RecipeData } from "@/lib/types";

export interface PlannedMeal {
  recipe: RecipeData;
  restaurantName: string | null;
  leftoversOfTitle: string | null;
  locked: boolean;
}

/** The meals on some dates, with their recipes, in two round trips. Needs connectDB() first. */
export async function loadMeals(planId: string, dates: string[]): Promise<Map<string, PlannedMeal>> {
  const entries = await MealHistory.find({ userId: planId, date: { $in: dates } }).lean();
  const ids = (values: (string | null | undefined)[]) => [...new Set(values.filter((v) => v && isValidId(v)))];

  const [recipes, restaurants] = await Promise.all([
    Recipe.find({ userId: planId, _id: { $in: ids(entries.flatMap((e) => [e.recipeId, e.leftoversOfId])) } }),
    Restaurant.find({ userId: planId, _id: { $in: ids(entries.map((e) => e.restaurantId)) } }),
  ]);
  const recipesById = new Map<string, RecipeData>(recipes.map((r) => [String(r._id), r.toJSON()]));
  const restaurantNames = new Map<string, string>(restaurants.map((r) => [String(r._id), r.name]));

  const meals = new Map<string, PlannedMeal>();
  for (const entry of entries) {
    const recipe = recipesById.get(entry.recipeId);
    if (!recipe) continue;
    meals.set(entry.date, {
      recipe,
      restaurantName: restaurantNames.get(entry.restaurantId) ?? null,
      leftoversOfTitle: recipesById.get(entry.leftoversOfId)?.title ?? null,
      locked: entry.locked ?? false,
    });
  }
  return meals;
}
