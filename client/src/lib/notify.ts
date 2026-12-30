// Holds the one message shown to the user by <Toast />.
export type Notice = { text: string; undo?: () => void };

let notice: Notice | null = null;
const listeners = new Set<() => void>();

function set(next: Notice | null) {
  notice = next;
  listeners.forEach((listener) => listener());
}

export const SAVE_ERROR = "Something went wrong and your change wasn't saved. Please try again.";
export const LOAD_ERROR = "Couldn't load your data. Check your connection and refresh.";

export const reportError = (text: string) => set({ text });
/** Says what was done and offers to reverse it. */
export const offerUndo = (text: string, undo: () => void) => set({ text, undo });
export const dismissNotice = () => set(null);
export const getNotice = () => notice;

export function subscribeToNotice(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
