import { useMemo, useState } from "react";
import { useCreateRecipe, useMealHistory, useRecipeCooked, useRecipes, useRestaurants, useSetMeals } from "@/lib/hooks";
import { MealChange, dateKeyDaysAgo, isRealRecipe, restoreChange } from "@/lib/meals";
import { dismissNotice, offerUndo } from "@/lib/notify";
import { sortForPicking } from "@/lib/randomize";
import { Recipe } from "@/lib/types";
import { toDateKey } from "@/lib/utils";

export type PickerKind = "recipe" | "restaurant" | "leftovers";

/** Everything the planner and the calendar share: the meals on some dates, changing them, and the open picker. */
export function usePlanner(dateKeys: string[]) {
  const { data: recipes } = useRecipes();
  const { data: restaurants } = useRestaurants();
  const { data: cooked } = useRecipeCooked();
  const setMeals = useSetMeals();
  const createRecipe = useCreateRecipe();
  const [picker, setPicker] = useState<{ date: string; kind: PickerKind } | null>(null);

  // The leftovers picker needs the last week, whichever dates are on screen
  const todayKey = toDateKey(new Date());
  const weekAgoKey = dateKeyDaysAgo(7);
  const { history, isLoaded } = useMealHistory([...dateKeys, weekAgoKey, todayKey]);

  const recipesById = useMemo(() => new Map(recipes?.map((r) => [r.id, r])), [recipes]);
  const restaurantsById = useMemo(() => new Map(restaurants?.map((r) => [r.id, r])), [restaurants]);

  const pickerRecipes = useMemo(() => sortForPicking(recipes ?? [], cooked ?? {}, todayKey), [recipes, cooked, todayKey]);

  /** The meal on a date, or undefined when it's empty or its recipe no longer exists. */
  const getMeal = (date: string) => {
    const entry = history[date];
    const recipe = entry?.recipeId ? recipesById.get(entry.recipeId) : undefined;
    if (!recipe) return undefined;
    return {
      recipe,
      restaurant: entry.restaurantId ? restaurantsById.get(entry.restaurantId) : undefined,
      leftoversOf: entry.leftoversOfId ? recipesById.get(entry.leftoversOfId) : undefined,
      locked: entry.locked ?? false,
    };
  };

  const getRecentMeals = () => {
    const latest = new Map<string, { recipe: Recipe; date: string }>();
    for (const date of Object.keys(history).sort()) {
      if (date < weekAgoKey || date > todayKey) continue;
      const recipe = getMeal(date)?.recipe;
      if (recipe && isRealRecipe(recipe)) latest.set(recipe.id, { recipe, date });
    }
    return [...latest.values()].sort((a, b) => b.date.localeCompare(a.date));
  };

  /** Saves changes. With a message, offers to undo them. */
  const change = (changes: MealChange[], undoMessage?: string) => {
    if (changes.length === 0) return;
    const before = changes.map(({ date }) => restoreChange(date, history[date]));
    // An older undo offer would overwrite this change, so replace or drop it
    if (undoMessage) offerUndo(undoMessage, () => setMeals.mutate(before));
    else dismissNotice();
    setMeals.mutate(changes);
  };

  const togglePicker = (date: string, kind: PickerKind) =>
    setPicker(picker?.date === date && picker.kind === kind ? null : { date, kind });

  const assignRecipe = (date: string, recipeId: string) => {
    const recipe = recipesById.get(recipeId);
    change([{ date, recipeId }]);
    // Eating out and leftovers have a follow-up question
    if (recipe?.isEatOut) setPicker({ date, kind: "restaurant" });
    else if (recipe?.isLeftovers) setPicker({ date, kind: "leftovers" });
    else setPicker(null);
  };

  /** Saves a new recipe with only a name, and plans it. Details can be filled in later. */
  const addRecipe = (date: string, title: string) => {
    setPicker(null);
    createRecipe.mutate(
      {
        title, description: "", tags: [], ingredients: [], steps: [],
        prepTimeMinutes: 0, cookTimeMinutes: 0, servings: 4, isFavorite: false,
      },
      { onSuccess: (recipe) => change([{ date, recipeId: recipe.id }]) }
    );
  };

  const assignRestaurant = (date: string, restaurantId: string) => {
    const recipeId = recipes?.find((r) => r.isEatOut)?.id;
    if (recipeId) change([{ date, recipeId, restaurantId }]);
    setPicker(null);
  };

  const assignLeftovers = (date: string, leftoversOfId: string) => {
    const recipeId = recipes?.find((r) => r.isLeftovers)?.id;
    if (recipeId) change([{ date, recipeId, leftoversOfId }]);
    setPicker(null);
  };

  const toggleLock = (date: string) => {
    const current = restoreChange(date, history[date]);
    if (current.recipeId) change([{ ...current, locked: !current.locked }]);
  };

  return {
    history, recipes, pickerRecipes, restaurants, isLoaded, todayKey, picker,
    getMeal, getRecentMeals, change, toggleLock, togglePicker,
    closePicker: () => setPicker(null),
    assignRecipe, addRecipe, assignRestaurant, assignLeftovers,
  };
}

export type Planner = ReturnType<typeof usePlanner>;
export type Meal = NonNullable<ReturnType<Planner["getMeal"]>>;
