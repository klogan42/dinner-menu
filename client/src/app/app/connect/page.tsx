import { auth } from "@/lib/auth";
import { theme } from "@/lib/styles";
import { ConnectButton } from "./connect-button";

// Opened by the iOS app to sign in. See lib/app-tokens.ts.
export default async function ConnectPage({ searchParams }: { searchParams: Promise<{ challenge?: string }> }) {
  const [session, { challenge }] = await Promise.all([auth(), searchParams]);
  return (
    <div className="max-w-md mx-auto text-center py-12">
      <h1 className={`${theme.heading} mb-3`}>Sign in to the Dinner Table app</h1>
      {session && challenge ? (
        <>
          <p className="font-display text-amber-800 mb-6 break-words">Continue as {session.user.email}?</p>
          <ConnectButton challenge={challenge} />
        </>
      ) : (
        <p className={theme.muted}>Open this page from the Dinner Table app on your iPhone.</p>
      )}
    </div>
  );
}
