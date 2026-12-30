import { RecipePickerDropdown } from "@/components/recipe-picker-dropdown";
import { RestaurantPickerDropdown } from "@/components/restaurant-picker-dropdown";
import { LeftoversPickerDropdown } from "@/components/leftovers-picker-dropdown";
import type { Planner } from "./use-planner";

interface MealPickerProps {
  planner: Planner;
  /** Show the picker only when it's open for this date; leave out to show it for any date. */
  date?: string;
  formatLastAte?: (recipeId: string) => string | null;
}

/** Whichever picker is open: a recipe, a restaurant, or what the leftovers are from. */
export function MealPicker({ planner, date, formatLastAte }: MealPickerProps) {
  const { picker, recipes, restaurants, closePicker } = planner;
  if (!picker || (date && picker.date !== date)) return null;

  switch (picker.kind) {
    case "recipe":
      return recipes ? (
        <RecipePickerDropdown
          recipes={planner.pickerRecipes}
          onSelect={(id) => planner.assignRecipe(picker.date, id)}
          onAdd={(title) => planner.addRecipe(picker.date, title)}
          onClose={closePicker}
          formatLastAte={formatLastAte}
        />
      ) : null;
    case "restaurant":
      return restaurants ? (
        <RestaurantPickerDropdown
          restaurants={restaurants}
          onSelect={(id) => planner.assignRestaurant(picker.date, id)}
          onClose={closePicker}
        />
      ) : null;
    case "leftovers":
      return (
        <LeftoversPickerDropdown
          recentRecipes={planner.getRecentMeals()}
          onSelect={(id) => planner.assignLeftovers(picker.date, id)}
          onClose={closePicker}
        />
      );
  }
}
