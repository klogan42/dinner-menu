import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fail, handle } from "@/lib/api-route";
import { redeemCode, revokeToken } from "@/lib/app-tokens";
import { clientIp, isRateLimited } from "@/lib/rate-limit";

const bodySchema = z.object({ code: z.string().min(1).max(200), verifier: z.string().min(43).max(128) });

// POST /api/app/token — the iOS app swaps its one-time code for a token
export async function POST(req: NextRequest) {
  return handle("POST /api/app/token", async () => {
    if (await isRateLimited(`app-token:${clientIp(req.headers)}`, 20, 60 * 1000)) {
      return fail("Too many attempts. Try again in a minute.", 429);
    }
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    const token = parsed.success && (await redeemCode(parsed.data.code, parsed.data.verifier));
    return token ? NextResponse.json({ token }) : fail("Sign-in expired. Please try again.", 401);
  });
}

// DELETE /api/app/token — sign the app out
export async function DELETE(req: NextRequest) {
  return handle("DELETE /api/app/token", async () => {
    const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (token) await revokeToken(token);
    return new NextResponse(null, { status: 204 });
  });
}
