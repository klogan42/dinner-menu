"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Undo2, X } from "lucide-react";
import { dismissNotice, getNotice, subscribeToNotice } from "@/lib/notify";

const UNDO_MS = 10_000;

/** Shows errors until dismissed, and undo offers for a few seconds. */
export function Toast() {
  const notice = useSyncExternalStore(subscribeToNotice, getNotice, () => null);

  useEffect(() => {
    if (!notice?.undo) return;
    const timer = setTimeout(dismissNotice, UNDO_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  if (!notice) return null;
  const { text, undo } = notice;

  return (
    <div
      role={undo ? "status" : "alert"}
      className={`fixed bottom-20 sm:bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm flex items-center gap-3 bg-white border rounded-xl shadow-lg p-4 ${undo ? "border-amber-300" : "border-red-300"}`}
    >
      <p className={`flex-1 font-display text-sm ${undo ? "text-amber-900" : "text-red-600"}`}>{text}</p>
      {undo && (
        <button
          onClick={() => { dismissNotice(); undo(); }}
          className="flex items-center gap-1 font-display text-sm text-amber-700 hover:text-amber-900 underline underline-offset-4 p-2 -my-2"
        >
          <Undo2 className="size-4" /> Undo
        </button>
      )}
      <button onClick={dismissNotice} aria-label="Dismiss" className={`p-2 -m-2 ${undo ? "text-amber-400 hover:text-amber-600" : "text-red-400 hover:text-red-600"}`}>
        <X className="size-4" />
      </button>
    </div>
  );
}
