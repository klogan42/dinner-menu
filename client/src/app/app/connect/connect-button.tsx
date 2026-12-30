"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { theme } from "@/lib/styles";

export function ConnectButton({ challenge }: { challenge: string }) {
  const [error, setError] = useState("");

  const connect = async () => {
    setError("");
    try {
      const res = await fetch("/api/app/code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challenge }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const { code } = await res.json();
      window.location.href = `dinnertable://auth?code=${encodeURIComponent(code)}`;
    } catch {
      setError("Couldn't sign in. Close this page and try again from the app.");
    }
  };

  const switchAccount = () =>
    signOut({ callbackUrl: `/signin?next=${encodeURIComponent(`/app/connect?challenge=${challenge}`)}` });

  return (
    <>
      <Button onClick={connect} className={`${theme.buttonPrimary} min-h-[44px] px-6`}>Continue</Button>
      <button onClick={switchAccount} className="block mx-auto mt-4 p-2 font-display text-sm text-amber-700 underline underline-offset-4">
        Use a different account
      </button>
      {error && <p role="alert" className="font-display text-sm text-red-600 mt-3">{error}</p>}
    </>
  );
}
