import { useState } from "react";
import { ClipboardCopy, Plus, Printer, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useShoppingAction, useShoppingState } from "@/lib/hooks";
import { reportError } from "@/lib/notify";
import { EMPTY_SHOPPING, buildShoppingList, groupByAisle, shoppingListText } from "@/lib/shopping";
import { theme } from "@/lib/styles";
import { Recipe } from "@/lib/types";

interface ShoppingListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The planned recipes, once for each day they're planned. */
  recipes: Recipe[];
}

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

export function ShoppingListDialog({ open, onOpenChange, recipes }: ShoppingListDialogProps) {
  const { data: state = EMPTY_SHOPPING, isSuccess } = useShoppingState();
  const { mutate } = useShoppingAction();
  const [newItem, setNewItem] = useState("");
  const [copied, setCopied] = useState(false);

  const items = buildShoppingList(recipes, state.items);
  const isChecked = (key: string) => state.checked.includes(key);
  const remaining = items.filter((item) => !isChecked(item.key));
  const missing = [...new Set(recipes.filter((r) => r.ingredients.length === 0).map((r) => r.title))];

  const addItem = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newItem.trim();
    if (!name) return;
    mutate({ type: "add", id: newId(), name });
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md mx-auto">
        <DialogHeader>
          <DialogTitle className={theme.cardTitle}>Shopping List</DialogTitle>
          <p className={`text-sm ${theme.muted}`}>
            For the next 7 days{items.length > 0 && ` · ${items.length - remaining.length} of ${items.length} done`}
          </p>
        </DialogHeader>

        <div data-print className="max-h-[50vh] overflow-y-auto space-y-4 font-display text-amber-900">
          {items.length === 0 && (
            <p className={theme.muted}>Nothing yet. Plan meals that have ingredients, or add an item below.</p>
          )}
          {groupByAisle(items).map((group) => (
            <section key={group.aisle}>
              <h3 className="text-xs text-amber-700 border-b border-amber-200 pb-1 mb-1">{group.aisle}</h3>
              <ul>
                {group.items.map((item) => (
                  <li key={item.key} className="flex items-center">
                    <label className="flex-1 flex items-center gap-3 min-h-[44px] sm:min-h-[36px] cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        checked={isChecked(item.key)}
                        disabled={!isSuccess}
                        onChange={(e) => mutate({ type: "check", key: item.key, checked: e.target.checked })}
                        className="size-5 accent-amber-500 shrink-0"
                      />
                      <span className={`text-base sm:text-sm break-words min-w-0 ${isChecked(item.key) ? "line-through opacity-50" : ""}`}>
                        {item.name}
                        {item.amount && <span className="text-amber-700/70 ml-2">{item.amount}</span>}
                      </span>
                    </label>
                    {item.customId && (
                      <button
                        onClick={() => mutate({ type: "remove", id: item.customId! })}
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

        <form onSubmit={addItem} className="flex gap-2">
          <input
            value={newItem}
            onChange={(e) => setNewItem(e.target.value)}
            maxLength={200}
            placeholder="Add an item..."
            aria-label="Add an item"
            className={`flex-1 min-w-0 ${theme.input} border px-3 py-2 text-base sm:text-sm`}
          />
          <Button type="submit" disabled={!isSuccess || !newItem.trim()} className={`${theme.buttonPrimary} min-h-[44px]`}>
            <Plus className="size-4" /> Add
          </Button>
        </form>

        <div className="flex flex-wrap gap-2 justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={() => mutate({ type: "reset" })}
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
      </DialogContent>
    </Dialog>
  );
}
