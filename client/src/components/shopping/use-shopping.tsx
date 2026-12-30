import { useEffect, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { SAVE_ERROR, reportError } from "@/lib/notify";
import { EMPTY_SHOPPING, ShoppingState, applyShoppingAction } from "@/lib/shopping";
import {
  flushOutbox, getOutbox, getServerOutbox, queueAction, subscribeToOutbox,
} from "@/lib/shopping-outbox";

const KEY = ["shopping-list"];
const RETRY_MS = 15_000;

const useOutbox = () => useSyncExternalStore(subscribeToOutbox, getOutbox, getServerOutbox);

/** Sends queued shopping changes from whichever page is open, retrying until they get through. */
export function ShoppingSync() {
  const qc = useQueryClient();
  const hasUnsent = useOutbox().queue.length > 0;

  useEffect(() => {
    if (!hasUnsent) return;
    const flush = () =>
      flushOutbox({
        send: async (action) => {
          await api.updateShoppingState(action);
          await qc.cancelQueries({ queryKey: KEY }); // a response from before this change would undo it on screen
        },
        onSent: (action) =>
          qc.setQueryData<ShoppingState>(KEY, (state) => state && applyShoppingAction(state, action)),
        onRejected: () => reportError(SAVE_ERROR),
      });
    flush();
    const timer = setInterval(flush, RETRY_MS);
    window.addEventListener("online", flush);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", flush);
    };
  }, [hasUnsent, qc]);

  return null;
}

/** The saved list with any unsent changes on top. */
export function useShopping() {
  const { queue, stalled } = useOutbox();
  // Refreshed often, since two people may be shopping from the same list
  const { data: saved, isSuccess } = useQuery({
    queryKey: KEY,
    queryFn: api.getShoppingState,
    refetchInterval: RETRY_MS,
    refetchOnWindowFocus: "always",
  });

  return {
    state: queue.reduce(applyShoppingAction, saved ?? EMPTY_SHOPPING),
    isLoaded: isSuccess,
    unsentCount: stalled ? queue.length : 0,
    act: queueAction,
  };
}
