import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { SignInPage } from "@/components/sign-in-page";
import { safeNextPath } from "@/lib/next-path";

export default async function SignInRoute({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const [session, { next }] = await Promise.all([auth(), searchParams]);
  const nextPath = safeNextPath(next);
  if (session) redirect(nextPath);
  return <SignInPage nextPath={nextPath} />;
}
