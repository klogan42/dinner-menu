import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { auth } from "@/lib/auth";
import { userIdForToken } from "@/lib/app-tokens";
import { clientPromise } from "@/lib/mongodb";

type AuthErr = { userId?: undefined; planId?: undefined; error: NextResponse };
type UserOk = { userId: string; error?: undefined };
type PlanOk = UserOk & { planId: string };

const unauthorized = (): AuthErr => ({
  error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
});

/** The signed-in account: from the iOS app's bearer token if one is sent, else the browser session. */
export async function requireUserId(): Promise<UserOk | AuthErr> {
  const token = (await headers()).get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  const userId = token ? await userIdForToken(token) : (await auth())?.user?.id;
  return userId ? { userId } : unauthorized();
}

/**
 * The id that recipes, meals, restaurants and shopping lists are stored under (in their `userId`
 * field). It's the account's own id, or the owner's when someone shares their plan with this account.
 */
export async function requirePlanId(): Promise<PlanOk | AuthErr> {
  const session = await requireUserId();
  if (session.error) return session;
  const planId = await planIdFor(session.userId);
  // A deleted account can still hold a valid session cookie
  return planId ? { userId: session.userId, planId } : unauthorized();
}

export async function planIdFor(userId: string): Promise<string | null> {
  if (!isValidId(userId)) return null;
  const db = (await clientPromise).db();
  const user = await db
    .collection("users")
    .findOne({ _id: new ObjectId(userId) }, { projection: { planId: 1 } });
  return user ? ((user.planId as string | undefined) ?? userId) : null;
}

export function isValidId(id: string): boolean {
  return /^[a-f0-9]{24}$/i.test(id);
}
