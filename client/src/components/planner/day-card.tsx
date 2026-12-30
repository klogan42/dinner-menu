import Link from "next/link";
import { ChevronDown, Clock, Dices, Lock, LockOpen, RefreshCw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { PlannerDay, isRealRecipe, longDayLabel } from "@/lib/meals";
import { theme } from "@/lib/styles";
import { MealDetail } from "./meal-detail";
import { MealPicker } from "./meal-picker";
import type { Planner } from "./use-planner";

const ICON_BUTTON = "text-amber-400 hover:text-amber-600 p-2 -m-1 shrink-0 transition-colors";

function DayHeading({ day }: { day: PlannerDay }) {
  return (
    <span className="font-display text-amber-900 text-sm">
      {day.isToday ? "Today" : day.date.toLocaleDateString("en-US", { weekday: "short" })}
      <span className="font-normal ml-1.5">
        {day.date.toLocaleDateString("en-US", { month: "short", day: "numeric" })}
      </span>
    </span>
  );
}

interface DayCardProps {
  day: PlannerDay;
  planner: Planner;
  onRandomize: () => void;
  formatLastAte: (recipeId: string) => string | null;
}

/** One day in the planner list, today or later. */
export function DayCard({ day, planner, onRandomize, formatLastAte }: DayCardProps) {
  const { dateKey } = day;
  const meal = planner.getMeal(dateKey);
  const label = longDayLabel(day.date);
  const minutes = meal ? meal.recipe.prepTimeMinutes + meal.recipe.cookTimeMinutes : 0;
  const openRecipes = () => planner.togglePicker(dateKey, "recipe");

  const dice = (
    <button onClick={onRandomize} className={ICON_BUTTON} title="Random recipe" aria-label={`Random recipe for ${label}`}>
      <Dices className="size-4" />
    </button>
  );

  return (
    <Card className={`${theme.card} ${day.isToday ? "ring-2 ring-amber-400/50 bg-amber-100/50" : ""}`} size="sm">
      <CardContent className="p-3 min-w-0">
        <div className="flex items-center justify-between gap-1 mb-0.5">
          <DayHeading day={day} />
          {meal && isRealRecipe(meal.recipe) && minutes > 0 && (
            <span className="text-xs text-amber-600/40 flex items-center gap-1 shrink-0">
              <Clock className="size-3.5" /> {minutes}m
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 min-w-0">
          {meal ? (
            <>
              {isRealRecipe(meal.recipe) ? (
                <Link href={`/recipes/${meal.recipe.id}`} className="flex-1 text-amber-800 hover:text-amber-600 font-display text-base truncate">
                  {meal.recipe.title}
                </Link>
              ) : (
                <MealDetail planner={planner} date={dateKey} meal={meal} className="flex-1 text-base" />
              )}
              <button onClick={openRecipes} className={ICON_BUTTON} title="Switch recipe" aria-label={`Switch recipe for ${label}`}>
                <RefreshCw className="size-4" />
              </button>
              {!meal.locked && dice}
              <button
                onClick={() => planner.toggleLock(dateKey)}
                className={`${ICON_BUTTON} ${meal.locked ? "text-amber-700" : ""}`}
                title={meal.locked ? "Unlock" : "Lock: Randomize and Clear will skip this day"}
                aria-label={`Lock ${label}`}
                aria-pressed={meal.locked}
              >
                {meal.locked ? <Lock className="size-4" /> : <LockOpen className="size-4" />}
              </button>
            </>
          ) : (
            <>
              <button
                onClick={openRecipes}
                className="flex-1 text-left text-amber-800 text-sm font-display py-2 px-3 rounded-xl border border-dashed border-amber-800 hover:border-amber-900 hover:text-amber-900 flex items-center justify-between min-h-[44px] transition-colors"
              >
                Choose a recipe...
                <ChevronDown className="size-4" />
              </button>
              {dice}
            </>
          )}
        </div>
        <MealPicker planner={planner} date={dateKey} formatLastAte={formatLastAte} />
      </CardContent>
    </Card>
  );
}

/** A day earlier this week: shows what was eaten, and lets you fill in where or what. */
export function PastDayCard({ day, planner }: { day: PlannerDay; planner: Planner }) {
  const meal = planner.getMeal(day.dateKey);
  return (
    <Card className={`${theme.card} opacity-60`} size="sm">
      <CardContent className="p-3 min-w-0">
        <DayHeading day={day} />
        {!meal ? (
          <div className="text-sm font-display text-amber-400/60">—</div>
        ) : isRealRecipe(meal.recipe) ? (
          <div className="text-sm font-display text-amber-700/70 truncate">{meal.recipe.title}</div>
        ) : (
          <MealDetail planner={planner} date={day.dateKey} meal={meal} className="mt-0.5" />
        )}
        <MealPicker planner={planner} date={day.dateKey} />
      </CardContent>
    </Card>
  );
}
