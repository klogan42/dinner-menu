"use client";

import { useState } from "react";
import { Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ImportedRecipe } from "@/lib/recipe-import";
import { theme } from "@/lib/styles";

/** Fills in the recipe form from a web page. */
export function ImportRecipe({ initialUrl = "", onImport }: { initialUrl?: string; onImport: (recipe: ImportedRecipe) => void }) {
  const [url, setUrl] = useState(initialUrl);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/recipes/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      const body = await res.json();
      if (res.ok) onImport(body);
      else setError(body.error);
    } catch {
      setError("Couldn't import. Check your connection and try again.");
    }
    setLoading(false);
  };

  return (
    <form onSubmit={handleSubmit} className={`${theme.card} p-4 mb-6`}>
      <label htmlFor="import-url" className="font-display text-amber-900 text-sm flex items-center gap-1.5 mb-2">
        <Link2 className="size-4" /> Have a link? Import the recipe
      </label>
      <div className="flex gap-2">
        <input
          id="import-url"
          type="url"
          required
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://..."
          className={`flex-1 min-w-0 ${theme.input} border px-3 py-2 text-base sm:text-sm`}
        />
        <Button type="submit" disabled={loading} className={`${theme.buttonPrimary} min-h-[44px]`}>
          {loading ? "Importing..." : "Import"}
        </Button>
      </div>
      {error && <p role="alert" className="font-display text-sm text-red-600 mt-2">{error}</p>}
    </form>
  );
}
