import { Lock, X } from "lucide-react";
import { MealDetail } from "@/components/planner/meal-detail";
import type { Planner } from "@/components/planner/use-planner";
import { longDayLabel } from "@/lib/meals";
import { cn, toDateKey } from "@/lib/utils";

interface CalendarDayProps {
  date: Date;
  planner: Planner;
}

function useDay({ date, planner }: CalendarDayProps) {
  const key = toDateKey(date);
  const meal = planner.getMeal(key);
  const label = longDayLabel(date);
  const isSelected = planner.picker?.date === key && planner.picker.kind === "recipe";
  return {
    key,
    meal,
    label,
    isSelected,
    isToday: key === planner.todayKey,
    isPast: key < planner.todayKey,
    select: () => planner.togglePicker(key, "recipe"),
    clear: (e: React.MouseEvent) => {
      e.stopPropagation();
      planner.change([{ date: key, recipeId: null }], `Cleared ${label}.`);
    },
    // The click bubbles to the day around it; the button makes the day reachable by keyboard
    dayButton: {
      type: "button" as const,
      "aria-label": `${label}: ${meal?.recipe.title ?? "no meal"}`,
      "aria-expanded": isSelected,
    },
  };
}

/** A day as a full-width row, for phones. */
export function CalendarRow(props: CalendarDayProps) {
  const { date, planner } = props;
  const { key, meal, label, isSelected, isToday, isPast, select, clear, dayButton } = useDay(props);

  return (
    <div
      onClick={select}
      className={cn(
        "flex items-center gap-3 px-3 py-2.5 rounded-xl border bg-white cursor-pointer transition-colors min-h-[52px] shadow-sm",
        isSelected
          ? "border-amber-400 ring-1 ring-amber-400/30"
          : isToday
            ? "border-amber-400/60 shadow-amber-200/50"
            : "border-amber-300/60 hover:shadow-md",
        isPast && !isSelected && "opacity-50"
      )}
    >
      <button {...dayButton} className="w-12 shrink-0 text-center font-display leading-tight">
        <span className={cn("block text-lg leading-tight", isToday ? "text-amber-600" : "text-amber-800/60")}>
          {date.getDate()}
        </span>
        <span className={cn("block text-[11px] leading-tight", isToday ? "text-amber-500" : "text-amber-600/40")}>
          {date.toLocaleDateString("en-US", { weekday: "short" })}
        </span>
      </button>

      <div className="flex-1 min-w-0">
        {meal ? (
          <>
            <span className={cn("text-base font-display", isPast ? "text-amber-700/50" : "text-amber-900")}>
              {meal.recipe.title}
            </span>
            <MealDetail planner={planner} date={key} meal={meal} className="mt-1" />
          </>
        ) : (
          <span className="text-sm font-display text-amber-400">{isPast ? "—" : "Tap to add..."}</span>
        )}
      </div>

      {meal?.locked && <Lock className="size-3.5 text-amber-500 shrink-0" aria-label="Locked" />}
      {meal && (
        <button onClick={clear} aria-label={`Clear ${label}`} className="text-amber-300 hover:text-red-400 p-2 -mr-1 transition-colors shrink-0">
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

/** A day as a grid square; compact for the month view. */
export function CalendarCell({ compact = false, ...props }: CalendarDayProps & { compact?: boolean }) {
  const { date, planner } = props;
  const { key, meal, label, isSelected, isToday, isPast, select, clear, dayButton } = useDay(props);

  return (
    <div
      onClick={select}
      className={cn(
        "min-w-0 border cursor-pointer transition-colors hover:bg-amber-50/60",
        compact ? "min-h-[3.25rem] sm:min-h-[4.5rem] p-1.5 sm:p-2 rounded-md" : "min-h-[6.5rem] p-2.5 rounded-xl",
        isSelected
          ? "border-amber-400 bg-amber-100/60 ring-1 ring-amber-400/30"
          : isToday
            ? "border-amber-400/60 bg-amber-100/40"
            : "border-amber-200/40",
        isPast && !isSelected && "opacity-60"
      )}
    >
      <div className="flex items-start justify-between">
        <button
          {...dayButton}
          className={cn(
            "font-display leading-tight",
            compact ? "text-xs sm:text-sm" : "text-lg",
            isToday ? "text-amber-600" : "text-amber-800/60"
          )}
        >
          {date.getDate()}
        </button>
        {meal && !compact && (
          <div className="flex items-center -mr-1 -mt-1">
            {meal.locked && <Lock className="size-3 text-amber-500" aria-label="Locked" />}
            <button onClick={clear} aria-label={`Clear ${label}`} className="text-amber-300 hover:text-red-400 p-1 transition-colors min-h-[28px] min-w-[28px] flex items-center justify-center">
              <X className="size-3.5" />
            </button>
          </div>
        )}
      </div>
      {meal && (
        <>
          <div
            className={cn(
              "font-display leading-snug",
              compact ? "mt-0.5 text-[10px] sm:text-xs line-clamp-2" : "mt-1 text-sm line-clamp-3",
              isPast ? "text-amber-700/50" : "text-amber-900"
            )}
          >
            {meal.recipe.title}
          </div>
          <MealDetail
            planner={planner}
            date={key}
            meal={meal}
            showIcon={!compact}
            className={cn("mt-0.5 max-w-full gap-1", compact ? "text-[9px] sm:text-xs" : "text-xs")}
          />
        </>
      )}
    </div>
  );
}
