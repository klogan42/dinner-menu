import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { findInvite } from "@/lib/household";
import { theme } from "@/lib/styles";
import { JoinButton } from "./join-button";

// The address contains the invite, so don't pass it on to other sites
export const metadata: Metadata = { title: "Join a dinner plan", referrer: "no-referrer", robots: { index: false } };

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [session, invite] = await Promise.all([auth(), findInvite(token)]);

  return (
    <div className="max-w-md mx-auto text-center py-12">
      <h1 className={`${theme.heading} mb-3`}>
        {invite ? `${invite.inviterName} invited you to their dinner plan` : "This invite has expired"}
      </h1>
      {!invite ? (
        <p className={theme.muted}>Ask for a new link. Each one works for 7 days.</p>
      ) : (
        <>
          <p className="font-display text-amber-800 mb-6">
            You&apos;ll share one calendar, recipe collection and shopping list. If you already have your own, it&apos;s
            kept, and comes back if you leave.
          </p>
          {session ? (
            <JoinButton token={token} />
          ) : (
            <Link
              href={`/signin?next=${encodeURIComponent(`/join/${token}`)}`}
              className={`${theme.buttonPrimary} inline-block px-6 py-3`}
            >
              Sign in or create an account to join
            </Link>
          )}
        </>
      )}
    </div>
  );
}
