"use client";

import { useState, useSyncExternalStore } from "react";
import { Share, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { theme } from "@/lib/styles";

const DISMISSED_KEY = "dinner-table-install-dismissed";

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
}

// Chrome fires this once, often before the component is on screen
let installEvent: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installEvent = e as InstallEvent;
    listeners.forEach((listener) => listener());
  });
}

type Method = "ios" | "button" | null;

function getMethod(): Method {
  const isPhone = window.matchMedia("(pointer: coarse)").matches;
  const isInstalled = window.matchMedia("(display-mode: standalone)").matches || "standalone" in navigator && navigator.standalone;
  if (!isPhone || isInstalled || localStorage.getItem(DISMISSED_KEY)) return null;
  if (installEvent) return "button";
  return /iPhone|iPad/.test(navigator.userAgent) ? "ios" : null;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** On phones, explains how to put the app on the home screen, until dismissed. */
export function InstallPrompt() {
  const method = useSyncExternalStore<Method>(subscribe, getMethod, () => null);
  const [closed, setClosed] = useState(false);
  if (!method || closed) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, "1");
    setClosed(true);
  };

  return (
    <div className={`${theme.card} p-4 mb-4 flex items-center gap-3 font-display text-sm text-amber-900`}>
      <p className="flex-1">
        {method === "ios" ? (
          <>
            Keep Dinner Table on your home screen: tap <Share className="inline size-4 -mt-1" aria-label="Share" /> then
            &ldquo;Add to Home Screen&rdquo;.
          </>
        ) : (
          "Keep Dinner Table on your home screen."
        )}
      </p>
      {method === "button" && (
        <Button onClick={async () => { await installEvent?.prompt(); dismiss(); }} className={`${theme.buttonPrimary} min-h-[44px]`}>
          Add
        </Button>
      )}
      <button onClick={dismiss} aria-label="Dismiss" className="text-amber-400 hover:text-amber-600 p-2 -m-2">
        <X className="size-4" />
      </button>
    </div>
  );
}
