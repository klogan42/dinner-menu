"use client";

import { useState } from "react";
import { useSession, signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { HouseholdCard } from "@/components/household-card";
import { theme } from "@/lib/styles";
import { deleteAccount, saveAccountName } from "@/lib/account";
import { clearOfflineData } from "@/lib/offline";
import { SAVE_ERROR, reportError } from "@/lib/notify";
import { Coffee, Mail } from "lucide-react";

export default function AccountPage() {
  const { data: session, update } = useSession();
  // The session loads after the first render, so show it until the user types.
  const [draft, setName] = useState<string | null>(null);
  const name = draft ?? session?.user?.name ?? "";
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleSaveName = async () => {
    setSaving(true);
    setSaved(false);
    if (await saveAccountName(name)) {
      // Passing data makes this a POST, which runs the jwt "update" trigger.
      await update({});
      setSaved(true);
    } else {
      reportError(SAVE_ERROR);
    }
    setSaving(false);
  };

  const handleDeleteAccount = async () => {
    if (!confirm("Are you sure? This will permanently delete your account and all your data. This cannot be undone.")) return;
    if (!confirm("Really delete everything? All recipes, meal history, and restaurants will be gone forever.")) return;
    setDeleting(true);
    if (await deleteAccount()) {
      await clearOfflineData();
      signOut({ callbackUrl: "/" });
    } else {
      setDeleting(false);
      reportError("Your account wasn't deleted. Please try again.");
    }
  };

  return (
    <div className="max-w-md mx-auto">
      <h1 className={`${theme.heading} mb-6`}>Account</h1>

      <div className={`${theme.card} p-5 mb-4`}>
        <div className="mb-4">
          <label className="text-sm font-display text-amber-700 block mb-1">Email</label>
          <div className="font-display text-amber-900">{session?.user?.email}</div>
        </div>

        <div className="mb-4">
          <label htmlFor="name" className="text-sm font-display text-amber-700 block mb-1">Name</label>
          <div className="flex gap-2">
            <input
              id="name"
              type="text"
              maxLength={100}
              value={name}
              onChange={(e) => { setName(e.target.value); setSaved(false); }}
              className={`flex-1 ${theme.input} border px-3 py-2 text-base sm:text-sm`}
            />
            <Button
              onClick={handleSaveName}
              disabled={saving || !name.trim()}
              className={`${theme.buttonPrimary} min-h-[44px]`}
            >
              {saving ? "..." : "Save"}
            </Button>
          </div>
          {saved && <p className="text-xs font-display text-green-600 mt-1">Saved</p>}
        </div>

      </div>

      <HouseholdCard />

      <div className={`${theme.card} p-5 mb-4`}>
        <h2 className="font-display text-amber-900 mb-1">Support Development</h2>
        <p className="text-sm font-display text-amber-700/60 mb-3">
          Dinner Table is free to use. If you like it, I could use a cup of joe.
        </p>
        <div className="flex gap-2 flex-wrap">
          <a
            href="https://buymeacoffee.com/kylelogan"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-amber-100 hover:bg-amber-200 text-amber-800 font-display text-sm rounded-xl transition-colors border border-amber-200/70"
          >
            <Coffee className="size-4" /> Buy me a coffee
          </a>
          <a
            href="mailto:klogan4242@gmail.com?subject=Dinner Table Feedback"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-amber-100 hover:bg-amber-200 text-amber-800 font-display text-sm rounded-xl transition-colors border border-amber-200/70"
          >
            <Mail className="size-4" /> Send feedback
          </a>
        </div>
      </div>

      <div className={`${theme.card} p-5`}>
        <h2 className="font-display text-amber-900 mb-2">Danger Zone</h2>
        <p className="text-sm font-display text-amber-700/60 mb-3">
          Permanently delete your account and all data. A plan you share stays with the others.
        </p>
        <Button
          variant="destructive"
          onClick={handleDeleteAccount}
          disabled={deleting}
          className="font-display min-h-[44px]"
        >
          {deleting ? "Deleting..." : "Delete Account"}
        </Button>
      </div>
    </div>
  );
}
