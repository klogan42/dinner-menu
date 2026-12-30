"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { SessionProvider } from "next-auth/react";
import { useState, useEffect } from "react";
import { createQueryClient } from "@/lib/query-client";
import { ShoppingSync } from "@/components/shopping/use-shopping";
import { Toast } from "@/components/toast";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(createQueryClient);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js");
    }
  }, []);

  return (
    <SessionProvider>
      <QueryClientProvider client={queryClient}>
        {children}
        <ShoppingSync />
        <Toast />
      </QueryClientProvider>
    </SessionProvider>
  );
}
