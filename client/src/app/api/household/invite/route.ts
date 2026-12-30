import { NextResponse } from "next/server";
import { handle } from "@/lib/api-route";
import { createInvite } from "@/lib/household";
import { requirePlanId } from "@/lib/session";

// POST /api/household/invite — a new invite path, valid for 7 days; replaces the previous one
export async function POST() {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("POST /api/household/invite", async () =>
    NextResponse.json({ path: `/join/${await createInvite(auth.userId, auth.planId)}` })
  );
}
