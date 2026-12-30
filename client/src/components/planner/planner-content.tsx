"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, ShoppingCart, Shuffle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { WelcomeCard } from "@/components/welcome-card";
import { MealCalendar } from "@/components/calendar/meal-calendar";
import { useRecipeCooked } from "@/lib/hooks";
import { isRealRecipe, longDayLabel, plannerDays } from "@/lib/meals";
import { reportError } from "@/lib/notify";
import { pickMeals } from "@/lib/randomize";
import { theme } from "@/lib/styles";
import { DayCard, PastDayCard } from "./day-card";
import { ShoppingListDialog } from "./shopping-list-dialog";
import { usePlanner } from "./use-planner";

export function PlannerContent() {
  const { past, current } = plannerDays();
  const planner = usePlanner([...past, ...current].map((d) => d.dateKey));
  const { recipes, todayKey, getMeal } = planner;
  const { data: cooked = {} } = useRecipeCooked();
  const [showPast, setShowPast] = useState(false);
  const [showShoppingList, setShowShoppingList] = useState(false);

  const pastMealCount = past.filter((d) => getMeal(d.dateKey)).length;
  const unlockedDates = current.map((d) => d.dateKey).filter((date) => !getMeal(date)?.locked);

  const formatLastAte = (recipeId: string) => {
    const last = cooked[recipeId]?.find((date) => date <= todayKey);
    if (!last) return null;
    return new Date(last + "T00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  };

  const randomize = (dates: string[], avoid: string[], message: string) => {
    const picks = pickMeals(recipes ?? [], { dates, today: todayKey, cooked, avoid });
    if (picks.length === 0) reportError("Add a recipe first, then Randomize can fill your week.");
    else planner.change(picks, message);
  };

  const plannedIds = (dates: string[]) => dates.flatMap((date) => getMeal(date)?.recipe.id ?? []);

  const randomizeWeek = () => {
    if (unlockedDates.length === 0) {
      reportError("Every day is locked. Unlock one to randomize it.");
      return;
    }
    const locked = current.map((d) => d.dateKey).filter((date) => !unlockedDates.includes(date));
    randomize(unlockedDates, plannedIds(locked), "Picked new meals for your week.");
  };

  const clearWeek = () => {
    const planned = unlockedDates.filter((date) => getMeal(date));
    planner.change(planned.map((date) => ({ date, recipeId: null })), "Cleared the next 7 days.");
  };

  if (!recipes) return <div className={theme.empty}>Loading...</div>;

  return (
    <div className="w-full min-w-0">
      <h1 className={`${theme.heading} mb-4`}>What&apos;s for Dinner?</h1>

      {recipes.filter(isRealRecipe).length === 0 && <WelcomeCard />}

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Calendar — left on desktop, below planner on mobile */}
        <div className="lg:w-[70%] order-2 lg:order-1">
          <Card className={theme.card}>
            <CardContent className="p-3 sm:p-4">
              <MealCalendar />
            </CardContent>
          </Card>
        </div>

        {/* Planner — right on desktop, top on mobile */}
        <div className="lg:w-[30%] min-w-0 order-1 lg:order-2">
          <div className="flex flex-wrap gap-2 mb-3">
            <Button onClick={randomizeWeek} disabled={!planner.isLoaded} aria-label="Randomize" className={`${theme.buttonPrimary} min-h-[44px]`}>
              <Shuffle className="size-4" /> <span className="hidden sm:inline">Randomize</span>
            </Button>
            <Button variant="outline" onClick={() => setShowShoppingList(true)} aria-label="Shopping List" className={`${theme.buttonOutline} min-h-[44px]`}>
              <ShoppingCart className="size-4" /> <span className="hidden sm:inline">Shopping List</span>
            </Button>
            <Button variant="outline" onClick={clearWeek} disabled={!planner.isLoaded} aria-label="Clear" className={`${theme.buttonOutline} min-h-[44px]`}>
              <Trash2 className="size-4" /> <span className="hidden sm:inline">Clear</span>
            </Button>
          </div>

          <div className="grid gap-2">
            {pastMealCount > 0 && (
              <>
                <button
                  onClick={() => setShowPast(!showPast)}
                  aria-expanded={showPast}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl border border-amber-200/60 bg-amber-50/50 hover:bg-amber-100/40 transition-colors min-h-[44px]"
                >
                  {showPast ? <ChevronDown className="size-4 text-amber-600 shrink-0" /> : <ChevronRight className="size-4 text-amber-600 shrink-0" />}
                  <span className="text-sm font-display text-amber-700">Earlier this week</span>
                  <span className="text-xs font-display text-amber-600 ml-auto">
                    {pastMealCount} {pastMealCount === 1 ? "meal" : "meals"}
                  </span>
                </button>
                {showPast && past.map((day) => <PastDayCard key={day.dateKey} day={day} planner={planner} />)}
              </>
            )}

            {current.map((day) => (
              <DayCard
                key={day.dateKey}
                day={day}
                planner={planner}
                formatLastAte={formatLastAte}
                onRandomize={() =>
                  randomize(
                    [day.dateKey],
                    plannedIds(current.map((d) => d.dateKey)),
                    `Picked a new meal for ${longDayLabel(day.date)}.`
                  )
                }
              />
            ))}
          </div>
        </div>
      </div>

      <ShoppingListDialog
        open={showShoppingList}
        onOpenChange={setShowShoppingList}
        recipes={current.flatMap((d) => getMeal(d.dateKey)?.recipe ?? []).filter(isRealRecipe)}
      />
    </div>
  );
}
