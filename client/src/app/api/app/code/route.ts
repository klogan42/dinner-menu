import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fail, handle } from "@/lib/api-route";
import { createCode } from "@/lib/app-tokens";
import { requireUserId } from "@/lib/session";

// POST /api/app/code — called by /app/connect to sign the iOS app in
export async function POST(req: NextRequest) {
  const auth = await requireUserId();
  if (auth.error) return auth.error;
  return handle("POST /api/app/code", async () => {
    const parsed = z
      .object({ challenge: z.string().regex(/^[\w-]{43}$/) })
      .safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("Invalid challenge", 400);
    return NextResponse.json({ code: await createCode(auth.userId, parsed.data.challenge) });
  });
}
