import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fail, handle } from "@/lib/api-route";
import { joinHousehold } from "@/lib/household";
import { requireUserId } from "@/lib/session";

// POST /api/household/join — accept an invite
export async function POST(req: NextRequest) {
  const auth = await requireUserId();
  if (auth.error) return auth.error;
  return handle("POST /api/household/join", async () => {
    const parsed = z.object({ token: z.string().min(1).max(100) }).safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("This invite isn't valid.", 400);
    switch (await joinHousehold(auth.userId, parsed.data.token)) {
      case "invalid":
        return fail("This invite has expired. Ask for a new one.", 404);
      case "has-members":
        return fail("Other people share your plan. Remove them on your Account page before joining another.", 409);
      default:
        return new NextResponse(null, { status: 204 });
    }
  });
}
