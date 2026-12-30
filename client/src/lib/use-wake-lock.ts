import { useEffect } from "react";

/** Keeps the screen on while the page is open, for following a recipe with messy hands. */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let done = false;

    const acquire = async () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (done) lock.release();
      } catch {
        // Refused, usually because the battery is low
      }
    };

    acquire();
    // The browser drops the lock whenever the page is hidden
    document.addEventListener("visibilitychange", acquire);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", acquire);
      lock?.release();
    };
  }, []);
}
