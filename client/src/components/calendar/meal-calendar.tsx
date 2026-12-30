"use client";

import { useState } from "react";
import { CalendarDays, CalendarRange, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { MealPicker } from "@/components/planner/meal-picker";
import { usePlanner } from "@/components/planner/use-planner";
import { cn, toDateKey } from "@/lib/utils";
import { CalendarCell, CalendarRow } from "./calendar-day";

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];
const DAYS_BEFORE_TODAY = 4;

const VIEWS = [
  { id: "2week", label: "2 Week", icon: CalendarRange },
  { id: "month", label: "Month", icon: CalendarDays },
] as const;
type View = (typeof VIEWS)[number]["id"];

/** Fourteen days, starting a little before today; `page` moves two weeks at a time. */
function getTwoWeeks(today: Date, page: number) {
  return Array.from({ length: 14 }, (_, i) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() - DAYS_BEFORE_TODAY + page * 14 + i)
  );
}

/** Every day of a month; `page` moves a month at a time. */
function getMonth(today: Date, page: number) {
  const first = new Date(today.getFullYear(), today.getMonth() + page, 1);
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return Array.from({ length }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1));
}

function rangeLabel(first: Date, last: Date) {
  const start = first.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const end =
    first.getMonth() === last.getMonth()
      ? last.getDate()
      : last.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${start} – ${end}, ${last.getFullYear()}`;
}

export function MealCalendar() {
  const today = new Date();
  const [view, setView] = useState<View>("2week");
  const [pages, setPages] = useState<Record<View, number>>({ "2week": 0, month: 0 });
  const [showPastDays, setShowPastDays] = useState(false);

  const page = pages[view];
  const days = view === "2week" ? getTwoWeeks(today, page) : getMonth(today, page);
  const planner = usePlanner(days.map(toDateKey));

  const goTo = (next: number) => {
    setPages({ ...pages, [view]: next });
    planner.closePicker();
  };
  const changeView = (next: View) => {
    setView(next);
    planner.closePicker();
  };

  const isPast = (day: Date) => toDateKey(day) < planner.todayKey;
  const collapsedDays = page === 0 ? days.filter(isPast) : [];
  const visibleDays = page === 0 ? days.filter((day) => !isPast(day)) : days;

  const renderRow = (day: Date) => (
    <div key={toDateKey(day)}>
      <CalendarRow date={day} planner={planner} />
      <MealPicker planner={planner} date={toDateKey(day)} />
    </div>
  );

  const arrow = "p-2 text-amber-400 hover:text-amber-600 min-h-[44px] min-w-[44px] flex items-center justify-center transition-colors";

  return (
    <div className="w-full">
      <div className="flex items-center justify-center gap-1 mb-3">
        <button onClick={() => goTo(page - 1)} aria-label="Previous" className={arrow}>
          <ChevronLeft className="size-5" />
        </button>
        <div className="text-center min-w-[160px]">
          <h2 className="text-sm font-display text-amber-900">
            {view === "2week"
              ? rangeLabel(days[0], days[days.length - 1])
              : days[0].toLocaleDateString("en-US", { month: "long", year: "numeric" })}
          </h2>
          {page !== 0 && (
            <button onClick={() => goTo(0)} className="text-xs font-display text-amber-500 hover:text-amber-600 mt-0.5 transition-colors">
              Back to today
            </button>
          )}
        </div>
        <button onClick={() => goTo(page + 1)} aria-label="Next" className={arrow}>
          <ChevronRight className="size-5" />
        </button>
      </div>

      <div className="flex justify-end mb-2">
        <div className="inline-flex rounded-lg border border-amber-200 overflow-hidden">
          {VIEWS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => changeView(id)}
              aria-pressed={view === id}
              className={cn(
                "flex items-center gap-1 px-3 py-1.5 text-xs font-display transition-colors min-h-[36px]",
                view === id ? "bg-amber-100 text-amber-700" : "text-amber-500/60 hover:text-amber-700 hover:bg-amber-50"
              )}
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === "2week" ? (
        <>
          {/* Phones: a list, with the picker under the chosen day */}
          <div className="sm:hidden space-y-1.5">
            {collapsedDays.length > 0 && (
              <button
                onClick={() => setShowPastDays(!showPastDays)}
                aria-expanded={showPastDays}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl border border-amber-200/60 bg-amber-50/50 hover:bg-amber-100/40 transition-colors min-h-[44px]"
              >
                {showPastDays ? <ChevronDown className="size-4 text-amber-600 shrink-0" /> : <ChevronRight className="size-4 text-amber-600 shrink-0" />}
                <span className="text-sm font-display text-amber-700">Last few days</span>
                <span className="text-xs font-display text-amber-600 ml-auto">{collapsedDays.length} days</span>
              </button>
            )}
            {showPastDays && collapsedDays.map(renderRow)}
            {visibleDays.map(renderRow)}
          </div>

          {/* Larger screens: two rows of seven, with the picker below */}
          <div className="hidden sm:block">
            <div className="grid grid-cols-7 gap-1.5 mb-1">
              {days.slice(0, 7).map((day) => (
                <div key={day.getDay()} className="text-center text-xs font-display text-amber-600/50 py-1">
                  {day.toLocaleDateString("en-US", { weekday: "short" })}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {days.map((day) => <CalendarCell key={toDateKey(day)} date={day} planner={planner} />)}
            </div>
            <MealPicker planner={planner} />
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-7 gap-1 mb-1">
            {DAY_LETTERS.map((letter, i) => (
              <div key={i} className="text-center text-xs font-display text-amber-600/50 py-1">{letter}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: days[0].getDay() }, (_, i) => <div key={`empty-${i}`} />)}
            {days.map((day) => <CalendarCell key={toDateKey(day)} date={day} planner={planner} compact />)}
          </div>
          <MealPicker planner={planner} />
        </>
      )}
    </div>
  );
}
