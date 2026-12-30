import { Store, UtensilsCrossed } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Meal, Planner } from "./use-planner";

interface MealDetailProps {
  planner: Planner;
  date: string;
  meal: Meal;
  className?: string;
  showIcon?: boolean;
}

/** The restaurant for "Eat Out", or the original meal for "Leftovers". Opens a picker to choose one. */
export function MealDetail({ planner, date, meal, className, showIcon = true }: MealDetailProps) {
  const { recipe, restaurant, leftoversOf } = meal;
  if (!recipe.isEatOut && !recipe.isLeftovers) return null;

  const chosen = recipe.isEatOut ? restaurant?.name : leftoversOf?.title;
  const Icon = recipe.isEatOut ? Store : UtensilsCrossed;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation(); // the calendar day around it opens the recipe picker
        planner.togglePicker(date, recipe.isEatOut ? "restaurant" : "leftovers");
      }}
      className={cn(
        "flex items-center gap-1.5 min-w-0 text-left font-display text-sm text-amber-800 hover:text-amber-600 transition-colors",
        className
      )}
    >
      {showIcon && <Icon className="size-3.5 text-amber-600 shrink-0" />}
      <span className={cn("truncate", chosen && "font-bold")}>
        {chosen ?? (recipe.isEatOut ? "Pick a spot..." : "What are you reheating?")}
      </span>
    </button>
  );
}
