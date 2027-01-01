"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { SAVE_ERROR, reportError } from "@/lib/notify";
import { theme } from "@/lib/styles";

/** Who shares this plan, with ways to invite, remove or leave. */
export function HouseholdCard() {
  const qc = useQueryClient();
  const { status } = useSession();
  const { data: members = [] } = useQuery({
    queryKey: ["household"], queryFn: api.getHousehold, enabled: status === "authenticated",
  });
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");

  const you = members.find((m) => m.isYou);

  const invite = async () => {
    let url;
    try {
      url = window.location.origin + (await api.createInvite()).path;
    } catch {
      reportError(SAVE_ERROR);
      return;
    }
    setLink(url);
    try {
      if (navigator.share) await navigator.share({ title: "Join my dinner plan", url });
      else {
        await navigator.clipboard.writeText(url);
        setNote("Link copied.");
      }
    } catch {
      // Closed the share sheet or copying was blocked; the link is on screen to copy by hand
    }
  };

  const remove = async (id: string, message: string) => {
    if (!confirm(message)) return;
    try {
      await api.removeMember(id);
      setLink(""); // it no longer works
      // Leaving switches to a different plan, so nothing loaded so far applies
      if (id === you?.id) await qc.resetQueries();
      else await qc.invalidateQueries({ queryKey: ["household"] });
    } catch {
      reportError(SAVE_ERROR);
    }
  };

  return (
    <div className={`${theme.card} p-5 mb-4`}>
      <h2 className="font-display text-amber-900 mb-1">Household</h2>
      <p className="text-sm font-display text-amber-700/60 mb-3">
        Share one plan, recipe collection and shopping list. Everyone can make changes.
      </p>

      {members.length > 1 && (
        <ul className="mb-3 divide-y divide-amber-200/60">
          {members.map((member) => (
            <li key={member.id} className="flex items-center justify-between min-h-[44px] font-display text-sm text-amber-900">
              <span>
                {member.name}
                {member.isYou && <span className="text-amber-700/60"> (you)</span>}
              </span>
              {!member.isOwner && (member.isYou || you?.isOwner) && (
                <button
                  onClick={() =>
                    remove(
                      member.id,
                      member.isYou
                        ? "Leave this plan? You'll go back to your own recipes and meals."
                        : `Remove ${member.name}? They'll go back to their own recipes and meals.`
                    )
                  }
                  className="text-amber-700 underline underline-offset-4 p-2 -mr-2"
                >
                  {member.isYou ? "Leave" : "Remove"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <Button variant="outline" onClick={invite} className={`${theme.buttonOutline} min-h-[44px]`}>
        <UserPlus className="size-4" /> Invite Someone
      </Button>
      {link && (
        <div className="mt-3">
          <input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.target.select()} className={`w-full ${theme.input} border px-3 py-2 text-base sm:text-sm`} />
          <p role="status" className="text-xs font-display text-amber-700/60 mt-1">
            {note} Works for 7 days. Anyone with the link can join.
          </p>
        </div>
      )}
    </div>
  );
}
