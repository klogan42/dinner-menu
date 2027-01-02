"use client";

import { useState } from "react";
import { ClipboardCopy, Plus, Printer, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMealHistory, useRecipes } from "@/lib/hooks";
import { daysAgo, isRealRecipe, nextDateKeys, nextSevenDateKeys } from "@/lib/meals";
import { reportError } from "@/lib/notify";
import { TICK_DAYS, groupByAisle, shoppingListFor, shoppingListText } from "@/lib/shopping";
import { theme } from "@/lib/styles";
import { useShopping } from "./use-shopping";

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

export function ShoppingList() {
  const { state, isLoaded, unsentCount, act } = useShopping();
  const dates = nextSevenDateKeys();
  const pastDates = nextDateKeys(TICK_DAYS, daysAgo(TICK_DAYS));
  const { history, isLoaded: mealsLoaded } = useMealHistory([...pastDates, ...dates]);
  const { data: allRecipes } = useRecipes();
  const [newItem, setNewItem] = useState("");
  const [copied, setCopied] = useState(false);

  // Once for each day it's planned
  const meals = [...pastDates, ...dates].flatMap((date) => {
    const recipe = allRecipes?.find((r) => r.id === history[date]?.recipeId);
    return recipe && isRealRecipe(recipe) ? [{ date, title: recipe.title, ingredients: recipe.ingredients }] : [];
  });
  const items = shoppingListFor(meals, dates[0], state);
  const remaining = items.filter((item) => !item.checked);
  const missing = [...new Set(meals.filter((m) => m.date >= dates[0] && m.ingredients.length === 0).map((m) => m.title))];

  const addItem = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newItem.trim();
    if (!name) return;
    act({ type: "add", id: newId(), name });
    setNewItem("");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shoppingListText(remaining));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      reportError("Couldn't copy the list. Your browser may be blocking the clipboard.");
    }
  };

  if (!isLoaded || !mealsLoaded || !allRecipes) return <div className={theme.empty}>Loading shopping list...</div>;

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <div>
        <h1 className={theme.heading}>Shopping List</h1>
        <p className={`text-sm ${theme.muted}`}>
          For the next 7 days{items.length > 0 && ` · ${items.length - remaining.length} of ${items.length} done`}
        </p>
        {unsentCount > 0 && (
          <p role="status" className="text-sm font-display text-amber-700 mt-1">
            You&apos;re offline. {unsentCount} {unsentCount === 1 ? "change" : "changes"} will sync when you&apos;re back.
          </p>
        )}
      </div>

      <form onSubmit={addItem} className="flex gap-2">
        <input
          value={newItem}
          onChange={(e) => setNewItem(e.target.value)}
          maxLength={200}
          placeholder="Add an item..."
          aria-label="Add an item"
          className={`flex-1 min-w-0 ${theme.input} border px-3 py-2 text-base sm:text-sm`}
        />
        <Button type="submit" disabled={!isLoaded || !newItem.trim()} className={`${theme.buttonPrimary} min-h-[44px]`}>
          <Plus className="size-4" /> Add
        </Button>
      </form>

      <div data-print className="space-y-4 font-display text-amber-900">
        {items.length === 0 && (
          <p className={theme.muted}>Nothing yet. Plan meals that have ingredients, or add an item above.</p>
        )}
        {groupByAisle(items).map((group) => (
          <section key={group.aisle}>
            <h3 className="text-xs text-amber-700 border-b border-amber-200 pb-1 mb-1">{group.aisle}</h3>
            <ul>
              {group.items.map((item) => (
                <li key={item.key} className="flex items-center">
                  <label className="flex-1 flex items-center gap-3 min-h-[44px] cursor-pointer min-w-0">
                    <input
                      type="checkbox"
                      checked={item.checked}
                      disabled={!isLoaded}
                      onChange={(e) => act({ type: "check", key: item.key, checked: e.target.checked })}
                      className="size-5 accent-amber-500 shrink-0"
                    />
                    <span className={`text-base break-words min-w-0 ${item.checked ? "line-through opacity-50" : ""}`}>
                      {item.name}
                      {item.amount && <span className="text-amber-700/70 ml-2">{item.amount}</span>}
                    </span>
                  </label>
                  {item.customId && (
                    <button
                      onClick={() => act({ type: "remove", id: item.customId! })}
                      aria-label={`Remove ${item.name}`}
                      className="text-amber-400 hover:text-red-500 p-3 print:hidden"
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {missing.length > 0 && (
        <p className={`text-xs ${theme.muted}`}>No ingredients saved for {missing.join(", ")}.</p>
      )}

      <div className="flex flex-wrap gap-2 justify-end">
        <Button
          variant="outline"
          size="sm"
          onClick={() => act({ type: "reset" })}
          disabled={state.checked.length === 0}
          title="Untick everything and remove the items you added and ticked"
          className={`${theme.buttonOutline} mr-auto`}
        >
          <RotateCcw className="size-4" /> Start over
        </Button>
        <Button variant="outline" size="sm" onClick={copy} disabled={remaining.length === 0} className={theme.buttonOutline}>
          <ClipboardCopy className="size-4" /> {copied ? "Copied" : "Copy"}
        </Button>
        <Button variant="outline" size="sm" onClick={() => window.print()} disabled={items.length === 0} className={theme.buttonOutline}>
          <Printer className="size-4" /> Print
        </Button>
      </div>
    </div>
  );
}
