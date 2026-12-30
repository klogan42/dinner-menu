"use client";

import { signIn } from "next-auth/react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { UtensilsCrossed } from "lucide-react";
import { clearOfflineData } from "@/lib/offline";

export function SignInPage({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<"signin" | "register">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    if (tab === "register") {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, name }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Registration failed");
        setLoading(false);
        return;
      }
    }

    const result = await signIn("credentials", { email, password, redirect: false });
    setLoading(false);

    if (result?.code === "too_many_attempts") {
      setError("Too many attempts. Try again in 15 minutes.");
    } else if (result?.error) {
      setError(tab === "register" ? "Account created! Please sign in." : "Invalid email or password");
      if (tab === "register") setTab("signin");
    } else {
      await clearOfflineData();
      router.push(nextPath);
      router.refresh();
    }
  };

  const handleGoogle = async () => {
    await clearOfflineData();
    signIn("google", { callbackUrl: nextPath });
  };

  return (
    <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center bg-amber-50/40 px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-2 mb-3">
            <UtensilsCrossed className="size-7 text-amber-600" />
            <h1 className="text-3xl font-display text-amber-900">Dinner Table</h1>
          </div>
          <p className="text-sm font-display text-amber-600/60">Plan your family dinners</p>
        </div>

        {/* Google */}
        <button
          onClick={handleGoogle}
          className="w-full flex items-center justify-center gap-3 py-3 px-4 border border-amber-200 rounded-xl bg-white hover:bg-amber-50 transition-colors text-amber-900 font-display text-sm mb-4"
        >
          <svg className="size-5" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          Continue with Google
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="flex-1 border-t border-amber-200/60" />
          <span className="text-xs font-display text-amber-600/40">or</span>
          <div className="flex-1 border-t border-amber-200/60" />
        </div>

        {/* Tabs */}
        <div className="flex mb-4 border border-amber-200 rounded-xl overflow-hidden">
          <button
            onClick={() => { setTab("signin"); setError(""); }}
            className={`flex-1 py-2 text-sm font-display transition-colors ${tab === "signin" ? "bg-amber-100 text-amber-900" : "text-amber-600/60 hover:text-amber-700"}`}
          >
            Sign in
          </button>
          <button
            onClick={() => { setTab("register"); setError(""); }}
            className={`flex-1 py-2 text-sm font-display transition-colors ${tab === "register" ? "bg-amber-100 text-amber-900" : "text-amber-600/60 hover:text-amber-700"}`}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleCredentials} className="space-y-3">
          {tab === "register" && (
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name" aria-label="Your name"
              autoComplete="name"
              className="w-full px-4 py-3 border border-amber-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-amber-400/50 focus:border-amber-400 font-display text-amber-900 placeholder:text-amber-400/60"
            />
          )}
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email" aria-label="Email"
            autoComplete="username"
            required
            className="w-full px-4 py-3 border border-amber-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-amber-400/50 focus:border-amber-400 font-display text-amber-900 placeholder:text-amber-400/60"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password" aria-label="Password"
            autoComplete={tab === "register" ? "new-password" : "current-password"}
            required
            minLength={8}
            className="w-full px-4 py-3 border border-amber-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-amber-400/50 focus:border-amber-400 font-display text-amber-900 placeholder:text-amber-400/60"
          />
          {error && <p role="alert" className="font-display text-red-500 text-sm text-center">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-display rounded-xl transition-colors"
          >
            {loading ? "..." : tab === "signin" ? "Sign in" : "Create account"}
          </button>
        </form>

        <p className="text-center text-xs text-amber-600/40 mt-6">
          <a href="/terms" className="hover:text-amber-600">Terms</a>
          {" · "}
          <a href="/privacy" className="hover:text-amber-600">Privacy</a>
        </p>
      </div>
    </div>
  );
}
