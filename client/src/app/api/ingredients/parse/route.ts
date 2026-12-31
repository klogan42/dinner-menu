import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fail, handle } from "@/lib/api-route";
import { parseIngredients } from "@/lib/ingredients";
import { requireUserId } from "@/lib/session";

// POST /api/ingredients/parse — read typed ingredient lines, so the iOS app doesn't need its own parser
export async function POST(req: NextRequest) {
  const auth = await requireUserId();
  if (auth.error) return auth.error;
  return handle("POST /api/ingredients/parse", async () => {
    const parsed = z.object({ text: z.string().max(20000) }).safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("Text required", 400);
    return NextResponse.json(parseIngredients(parsed.data.text).slice(0, 100));
  });
}
