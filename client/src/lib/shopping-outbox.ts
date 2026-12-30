import { ApiError } from "./api";
import type { ShoppingAction } from "./shopping";

// Shopping changes wait here until the server has them, so ticking works with no signal in a store.
// They're kept in localStorage to survive closing the app, and every action is safe to send twice.

const STORAGE_KEY = "dinner-table-shopping-outbox";
const EMPTY: Outbox = { queue: [], stalled: false };

interface Outbox {
  queue: ShoppingAction[];
  /** True when the last attempt couldn't reach the server. */
  stalled: boolean;
}

let outbox: Outbox | null = null;
let sending = false;
const listeners = new Set<() => void>();

function read(): Outbox {
  try {
    const queue = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(queue) ? { queue, stalled: false } : EMPTY;
  } catch {
    return EMPTY;
  }
}

function update(next: Outbox) {
  outbox = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next.queue));
  } catch {
    // Storage can be full or unavailable; the changes still last until the page closes
  }
  listeners.forEach((listener) => listener());
}

export const getOutbox = () => (outbox ??= read());
export const getServerOutbox = () => EMPTY;

export function subscribeToOutbox(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const queueAction = (action: ShoppingAction) =>
  update({ ...getOutbox(), queue: [...getOutbox().queue, action] });

/** Forgets unsent changes, so they can't be sent as whoever signs in next. */
export const clearOutbox = () => update(EMPTY);

const isPermanent = (err: unknown) =>
  err instanceof ApiError && err.status >= 400 && err.status < 500 && ![401, 408, 429].includes(err.status);

interface SendOptions {
  send: (action: ShoppingAction) => Promise<unknown>;
  onSent: (action: ShoppingAction) => void;
  onRejected: () => void;
}

/** Sends waiting changes in order. Stops at the first that can't get through, to try again later. */
export async function flushOutbox({ send, onSent, onRejected }: SendOptions) {
  if (sending) return;
  sending = true;
  try {
    while (getOutbox().queue.length > 0) {
      const action = getOutbox().queue[0];
      try {
        await send(action);
        if (getOutbox().queue[0] !== action) continue; // cleared while sending
        onSent(action);
      } catch (err) {
        if (getOutbox().queue[0] !== action) continue;
        if (!isPermanent(err)) {
          update({ ...getOutbox(), stalled: true });
          return;
        }
        onRejected(); // sending it again would never work, and would block the rest
      }
      update({ queue: getOutbox().queue.slice(1), stalled: false });
    }
  } finally {
    sending = false;
  }
}
