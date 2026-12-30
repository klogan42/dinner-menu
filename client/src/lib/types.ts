export interface Ingredient {
  name: string;
  amount: string;
  unit: string;
}

export interface Recipe {
  id: string;
  title: string;
  description: string;
  tags: string[];
  ingredients: Ingredient[];
  steps: string[];
  prepTimeMinutes: number;
  cookTimeMinutes: number;
  servings: number;
  /** The web page it was imported from. */
  sourceUrl?: string;
  isFavorite: boolean;
  isEatOut?: boolean;
  isLeftovers?: boolean;
  createdAt: string;
}

export interface Restaurant {
  id: string;
  name: string;
  cuisine: string;
  rating: number;
  notes: string;
  isFavorite: boolean;
  createdAt: string;
}

export interface MealHistoryEntry {
  recipeId: string | null;
  restaurantId?: string | null;
  leftoversOfId?: string | null;
  /** Randomize and Clear leave locked days alone. */
  locked?: boolean;
}

/** What deleting returns, so it can be undone. */
export interface DeletedRecipe {
  recipe: Recipe;
  meals: { date: string; locked: boolean }[];
  leftoversDates: string[];
}

export interface DeletedRestaurant {
  restaurant: Restaurant;
  visitDates: string[];
}
