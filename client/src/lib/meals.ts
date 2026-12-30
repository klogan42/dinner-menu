import type { MealHistoryEntry } from "./types";
import { toDateKey } from "./utils";

type SystemFlags = { isEatOut?: boolean; isLeftovers?: boolean };

/** A recipe the user can cook, as opposed to the built-in "Eat Out" and "Leftovers" entries. */
export function isRealRecipe(recipe: SystemFlags) {
  return !recipe.isEatOut && !recipe.isLeftovers;
}

/** Every tag on the user's own recipes, alphabetically. */
export function tagsInUse(recipes: (SystemFlags & { tags: string[] })[]) {
  return [...new Set(recipes.filter(isRealRecipe).flatMap((r) => r.tags))].sort((a, b) => a.localeCompare(b));
}

/** Date keys for a date and the days after it. */
export function nextDateKeys(count: number, today = new Date()) {
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(today);
    date.setDate(today.getDate() + i);
    return toDateKey(date);
  });
}

export const nextSevenDateKeys = (today = new Date()) => nextDateKeys(7, today);

export function daysAgo(days: number, today = new Date()) {
  const date = new Date(today);
  date.setDate(date.getDate() - days);
  return date;
}

/** The local calendar date a number of days before today. */
export const dateKeyDaysAgo = (days: number, today = new Date()) => toDateKey(daysAgo(days, today));

/** Today's date in an IANA time zone. Throws RangeError for an unknown zone. */
export function dateKeyInTimeZone(timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export interface PlannerDay {
  date: Date;
  dateKey: string;
  isToday: boolean;
}

/** The planner's days: earlier this week (from Sunday), then today and the next six. */
export function plannerDays(today = new Date()): { past: PlannerDay[]; current: PlannerDay[] } {
  const day = (offset: number) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    return { date, dateKey: toDateKey(date), isToday: offset === 0 };
  };
  const sinceSunday = today.getDay();
  return {
    past: Array.from({ length: sinceSunday }, (_, i) => day(i - sinceSunday)),
    current: Array.from({ length: 7 }, (_, i) => day(i)),
  };
}

/** The distinct months covering some dates, as {year, month} with month 1-12. */
export function monthsOf(dateKeys: string[]) {
  return [...new Set(dateKeys.map((key) => key.slice(0, 7)))].map((key) => {
    const [year, month] = key.split("-").map(Number);
    return { year, month };
  });
}

/** One day's new meal; a null recipe clears the day. Leaving out `locked` keeps it as it was. */
export interface MealChange extends MealHistoryEntry {
  date: string;
}

/** The change that puts a day back to how it is now. */
export function restoreChange(date: string, entry: MealHistoryEntry | undefined): MealChange {
  if (!entry?.recipeId) return { date, recipeId: null };
  return {
    date,
    recipeId: entry.recipeId,
    restaurantId: entry.restaurantId ?? null,
    leftoversOfId: entry.leftoversOfId ?? null,
    locked: entry.locked ?? false,
  };
}

export function longDayLabel(date: Date) {
  return date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}
