import { clearOutbox } from "./shopping-outbox";

/** Removes the pages and meal data sw.js saved, so the next person on this device can't see them. */
export async function clearOfflineData() {
  clearOutbox();
  if (!("caches" in window)) return;
  try {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("dinner-table-data")).map((key) => caches.delete(key)));
  } catch {
    // Storage can be unavailable (e.g. private browsing); never block signing in or out.
  }
}
