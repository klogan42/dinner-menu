"use client";

import { useQueries, useQuery, useMutation, useQueryClient, QueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { MealChange, monthsOf } from "./meals";
import { SAVE_ERROR, offerUndo, reportError } from "./notify";
import { EMPTY_SHOPPING, ShoppingAction, ShoppingState, applyShoppingAction } from "./shopping";
import { MealHistoryEntry, Recipe, Restaurant } from "./types";

type MonthHistory = Record<string, MealHistoryEntry>;

/**
 * Refetches everything a deleted or restored recipe or restaurant can appear in. `deletedId` is only
 * marked stale: its page may still be open, and refetching it would report a "not found" error.
 */
function refreshAfterDelete(qc: QueryClient, deletedId?: string) {
  for (const key of ["recipes", "restaurants", "mealhistory", "recipe-cooked", "recipe-history", "restaurant-visits"]) {
    if (deletedId) qc.invalidateQueries({ queryKey: [key, deletedId], refetchType: "none" });
    qc.invalidateQueries({ queryKey: [key], predicate: ({ queryKey }) => !deletedId || queryKey[1] !== deletedId });
  }
}

function offerRestore(qc: QueryClient, name: string, restore: () => Promise<void>) {
  offerUndo(`Deleted "${name}".`, () => {
    restore()
      .catch(() => reportError(SAVE_ERROR))
      .finally(() => refreshAfterDelete(qc));
  });
}

export function useRecipes() {
  return useQuery({ queryKey: ["recipes"], queryFn: api.getRecipes });
}

export function useRecipe(id: string) {
  return useQuery({
    queryKey: ["recipes", id],
    queryFn: () => api.getRecipe(id),
    enabled: !!id,
  });
}

export function useCreateRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (recipe: Omit<Recipe, "id" | "createdAt">) =>
      api.createRecipe(recipe),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["recipes"] }),
  });
}

export function useUpdateRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      recipe,
    }: {
      id: string;
      recipe: Omit<Recipe, "id" | "createdAt">;
    }) => api.updateRecipe(id, recipe),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["recipes"] }),
  });
}

export function useDeleteRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteRecipe(id),
    onSuccess: (deleted) => {
      refreshAfterDelete(qc, deleted.recipe.id);
      offerRestore(qc, deleted.recipe.title, () => api.restoreRecipe(deleted));
    },
  });
}

export function useToggleFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.toggleFavorite(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["recipes"] }),
  });
}

/** Meals for every month that contains one of the dates. */
export function useMealHistory(dateKeys: string[]) {
  return useQueries({
    queries: monthsOf(dateKeys).map(({ year, month }) => ({
      queryKey: ["mealhistory", year, month],
      queryFn: () => api.getMealHistory(year, month),
      staleTime: 30_000, // reduce background refetch races with optimistic updates
    })),
    combine: (results) => ({
      history: Object.assign({}, ...results.map((r) => r.data)) as MonthHistory,
      isLoaded: results.every((r) => r.isSuccess),
    }),
  });
}

export function useRecipeCooked() {
  return useQuery({ queryKey: ["recipe-cooked"], queryFn: api.getRecipeCooked });
}

export function useRecipeHistory(id: string) {
  return useQuery({
    queryKey: ["recipe-history", id],
    queryFn: () => api.getRecipeHistory(id),
    enabled: !!id,
  });
}

/** Applies changes to the loaded months and returns those months as they were. */
function updateMealCache(qc: QueryClient, changes: MealChange[]) {
  return monthsOf(changes.map((c) => c.date)).flatMap(({ year, month }) => {
    const queryKey = ["mealhistory", year, month];
    const previous = qc.getQueryData<MonthHistory>(queryKey);
    if (!previous) return [];
    const updated = { ...previous };
    for (const { date, ...entry } of changes) {
      const [y, m] = date.split("-").map(Number);
      if (y !== year || m !== month) continue;
      if (entry.recipeId === null) delete updated[date];
      else updated[date] = { ...entry, locked: entry.locked ?? previous[date]?.locked };
    }
    qc.setQueryData(queryKey, updated);
    return [{ queryKey, previous }];
  });
}

export function useSetMeals() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["set-meals"],
    // Send one save at a time, so an undo can't arrive before the change it reverses
    scope: { id: "set-meals" },
    mutationFn: (changes: MealChange[]) => api.setMeals(changes),
    onMutate: async (changes) => {
      await Promise.all(
        monthsOf(changes.map((c) => c.date)).map(({ year, month }) =>
          qc.cancelQueries({ queryKey: ["mealhistory", year, month] })
        )
      );
      return updateMealCache(qc, changes);
    },
    onSuccess: (_data, changes) => {
      // Confirm the cache update, in case a stale refetch reverted it — unless a newer save is waiting
      if (qc.isMutating({ mutationKey: ["set-meals"] }) === 1) updateMealCache(qc, changes);
    },
    onError: (_err, _changes, months) => {
      for (const { queryKey, previous } of months ?? []) {
        qc.setQueryData(queryKey, previous);
        // The snapshot can predate other saves made at the same time, so refetch.
        qc.invalidateQueries({ queryKey });
      }
    },
    onSettled: () => {
      // Don't invalidate mealhistory — we manage it directly to avoid race conditions
      qc.invalidateQueries({ queryKey: ["restaurant-visits"] });
      qc.invalidateQueries({ queryKey: ["recipe-history"] });
      qc.invalidateQueries({ queryKey: ["recipe-cooked"] });
    },
  });
}

const SHOPPING_KEY = ["shopping-list"];

export function useShoppingState() {
  return useQuery({ queryKey: SHOPPING_KEY, queryFn: api.getShoppingState });
}

export function useShoppingAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: SHOPPING_KEY,
    scope: { id: "shopping-list" },
    mutationFn: (action: ShoppingAction) => api.updateShoppingState(action),
    onMutate: async (action) => {
      await qc.cancelQueries({ queryKey: SHOPPING_KEY });
      qc.setQueryData<ShoppingState>(SHOPPING_KEY, (state) => applyShoppingAction(state ?? EMPTY_SHOPPING, action));
    },
    onSettled: () => {
      // Pick up the server's version once the last change is in; this also reverts failed ones
      if (qc.isMutating({ mutationKey: SHOPPING_KEY }) === 1) qc.invalidateQueries({ queryKey: SHOPPING_KEY });
    },
  });
}

// Restaurant hooks
export function useRestaurants() {
  return useQuery({ queryKey: ["restaurants"], queryFn: api.getRestaurants });
}

export function useRestaurant(id: string) {
  return useQuery({
    queryKey: ["restaurants", id],
    queryFn: () => api.getRestaurant(id),
    enabled: !!id,
  });
}

export function useCreateRestaurant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (restaurant: Omit<Restaurant, "id" | "createdAt">) =>
      api.createRestaurant(restaurant),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["restaurants"] }),
  });
}

export function useUpdateRestaurant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      restaurant,
    }: {
      id: string;
      restaurant: Omit<Restaurant, "id" | "createdAt">;
    }) => api.updateRestaurant(id, restaurant),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["restaurants"] }),
  });
}

export function useDeleteRestaurant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteRestaurant(id),
    onSuccess: (deleted) => {
      refreshAfterDelete(qc, deleted.restaurant.id);
      offerRestore(qc, deleted.restaurant.name, () => api.restoreRestaurant(deleted));
    },
  });
}

export function useRestaurantVisits() {
  return useQuery({ queryKey: ["restaurant-visits"], queryFn: api.getRestaurantVisits });
}

export function useToggleRestaurantFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.toggleRestaurantFavorite(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["restaurants"] }),
  });
}
