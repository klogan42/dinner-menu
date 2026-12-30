import Link from "next/link";
import { ChevronRight, Clock } from "lucide-react";
import type { Meal } from "./use-planner";

/** What's for dinner today, big enough to read at a glance. */
export function TonightCard({ meal }: { meal: Meal }) {
  const { recipe, restaurant, leftoversOf } = meal;
  const minutes = recipe.prepTimeMinutes + recipe.cookTimeMinutes;
  const title = restaurant?.name ?? leftoversOf?.title ?? recipe.title;
  const note = recipe.isEatOut || recipe.isLeftovers ? (title === recipe.title ? "" : recipe.title) : minutes ? `${minutes} min` : "";
  const href = restaurant ? `/restaurants/${restaurant.id}` : `/recipes/${leftoversOf?.id ?? recipe.id}`;

  return (
    <Link
      href={href}
      className="flex items-center gap-3 mb-4 p-4 sm:p-5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white shadow-sm transition-colors"
    >
      <span className="flex-1 min-w-0 font-display">
        <span className="block text-sm">Tonight</span>
        <span className="block text-2xl sm:text-3xl leading-tight break-words">{title}</span>
        {note && (
          <span className="flex items-center gap-1 text-sm mt-1">
            {!recipe.isEatOut && !recipe.isLeftovers && <Clock className="size-3.5" />} {note}
          </span>
        )}
      </span>
      <ChevronRight className="size-6 shrink-0" />
    </Link>
  );
}
