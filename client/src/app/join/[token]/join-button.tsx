"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { clearOfflineData } from "@/lib/offline";
import { theme } from "@/lib/styles";

export function JoinButton({ token }: { token: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(false);

  const join = async () => {
    setJoining(true);
    setError("");
    try {
      const res = await fetch("/api/household/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (res.ok) {
        // Everything loaded so far belongs to the old plan
        await clearOfflineData();
        qc.clear();
        router.push("/");
        return;
      }
      setError((await res.json()).error);
    } catch {
      setError("Couldn't join. Check your connection and try again.");
    }
    setJoining(false);
  };

  return (
    <>
      <Button onClick={join} disabled={joining} className={`${theme.buttonPrimary} min-h-[44px] px-6`}>
        {joining ? "Joining..." : "Join"}
      </Button>
      {error && <p role="alert" className="font-display text-sm text-red-600 mt-3">{error}</p>}
    </>
  );
}
