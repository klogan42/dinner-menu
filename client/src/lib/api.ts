import { DeletedRecipe, DeletedRestaurant, Recipe, Restaurant, MealHistoryEntry } from "./types";
import type { HouseholdMember } from "./household";
import type { MealChange } from "./meals";
import type { ShoppingAction, ShoppingState } from "./shopping";

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`API error: ${status}`);
  }
}

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    throw new ApiError(res.status);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text);
}

export const api = {
  getRecipes: () => fetchJson<Recipe[]>("/api/recipes"),

  getRecipe: (id: string) => fetchJson<Recipe>(`/api/recipes/${id}`),

  createRecipe: (recipe: Omit<Recipe, "id" | "createdAt">) =>
    fetchJson<Recipe>("/api/recipes", {
      method: "POST",
      body: JSON.stringify(recipe),
    }),

  updateRecipe: (id: string, recipe: Omit<Recipe, "id" | "createdAt">) =>
    fetchJson<Recipe>(`/api/recipes/${id}`, {
      method: "PUT",
      body: JSON.stringify(recipe),
    }),

  deleteRecipe: (id: string) =>
    fetchJson<DeletedRecipe>(`/api/recipes/${id}`, { method: "DELETE" }),

  restoreRecipe: (deleted: DeletedRecipe) =>
    fetchJson<void>(`/api/recipes/${deleted.recipe.id}/restore`, {
      method: "POST",
      body: JSON.stringify(deleted),
    }),

  toggleFavorite: (id: string) =>
    fetchJson<Recipe>(`/api/recipes/${id}/favorite`, { method: "PATCH" }),

  getRecipeHistory: (id: string) =>
    fetchJson<{ date: string; restaurantId: string | null }[]>(`/api/recipes/${id}/history`),

  getRecipeCooked: () =>
    fetchJson<Record<string, string[]>>("/api/recipes/cooked"),

  getMealHistory: (year: number, month: number) =>
    fetchJson<Record<string, MealHistoryEntry>>(`/api/mealhistory?year=${year}&month=${month}`),

  setMeals: (changes: MealChange[]) =>
    fetchJson<void>("/api/mealhistory", { method: "PUT", body: JSON.stringify({ changes }) }),

  getShoppingState: () => fetchJson<ShoppingState>("/api/shopping-list"),

  updateShoppingState: (action: ShoppingAction) =>
    fetchJson<void>("/api/shopping-list", { method: "PATCH", body: JSON.stringify(action) }),

  getHousehold: () => fetchJson<HouseholdMember[]>("/api/household"),

  createInvite: () => fetchJson<{ path: string }>("/api/household/invite", { method: "POST" }),

  removeMember: (id: string) => fetchJson<void>(`/api/household/members/${id}`, { method: "DELETE" }),

  // Restaurants
  getRestaurants: () => fetchJson<Restaurant[]>("/api/restaurants"),

  getRestaurant: (id: string) => fetchJson<Restaurant>(`/api/restaurants/${id}`),

  createRestaurant: (restaurant: Omit<Restaurant, "id" | "createdAt">) =>
    fetchJson<Restaurant>("/api/restaurants", {
      method: "POST",
      body: JSON.stringify(restaurant),
    }),

  updateRestaurant: (id: string, restaurant: Omit<Restaurant, "id" | "createdAt">) =>
    fetchJson<Restaurant>(`/api/restaurants/${id}`, {
      method: "PUT",
      body: JSON.stringify(restaurant),
    }),

  deleteRestaurant: (id: string) =>
    fetchJson<DeletedRestaurant>(`/api/restaurants/${id}`, { method: "DELETE" }),

  restoreRestaurant: (deleted: DeletedRestaurant) =>
    fetchJson<void>(`/api/restaurants/${deleted.restaurant.id}/restore`, {
      method: "POST",
      body: JSON.stringify(deleted),
    }),

  toggleRestaurantFavorite: (id: string) =>
    fetchJson<Restaurant>(`/api/restaurants/${id}/favorite`, { method: "PATCH" }),

  getRestaurantVisits: () =>
    fetchJson<Record<string, string[]>>("/api/restaurants/visits"),
};
