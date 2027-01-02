import { ShoppingList, IShoppingList } from "@/models/ShoppingList";
import { ShoppingState, TICK_DAYS, customKey } from "@/lib/shopping";

// The list covers a week, so a tick older than that belongs to an earlier shop
const CHECK_LASTS_MS = TICK_DAYS * 24 * 60 * 60 * 1000;

function toState(list: IShoppingList | null): ShoppingState {
  const checked = list?.checked ?? [];
  const isCurrent = (c: { at: Date }) => c.at.getTime() > Date.now() - CHECK_LASTS_MS;
  const bought = new Set(checked.filter((c) => !isCurrent(c)).map((c) => c.key));
  return {
    checked: checked.filter(isCurrent).map((c) => c.key),
    items: (list?.items ?? [])
      .filter((item) => !bought.has(customKey(item.id)))
      .map(({ id, name }) => ({ id, name })),
  };
}

/** A plan's ticks and typed-in items. Needs connectDB() first. */
export async function getShoppingState(planId: string) {
  return toState(await ShoppingList.findOne({ userId: planId }).lean<IShoppingList>());
}
