import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fail, handle } from "@/lib/api-route";
import { clientIp, isRateLimited } from "@/lib/rate-limit";
import { canReadPhotos, readRecipePhotos } from "@/lib/recipe-photo";
import { requireUserId } from "@/lib/session";

export const maxDuration = 60;

const DAY = 24 * 60 * 60 * 1000;
// Each scan costs a few cents. Plans are free to start, so a limit for each one isn't enough by itself.
const PER_USER_DAILY = 20;
const PER_ADDRESS_DAILY = 40;
const EVERYONE_MONTHLY = 500;

const bodySchema = z.object({
  // Base64 JPEGs. Vercel turns away requests over 4.5 MB.
  pages: z.array(z.base64().startsWith("/9j/").max(4_200_000)).min(1).max(5),
});

// POST /api/recipes/scan — read a recipe from photos with Claude; neither the photos nor the recipe are saved.
// The iPhone app reads the photos itself if this fails.
export async function POST(req: NextRequest) {
  const auth = await requireUserId();
  if (auth.error) return auth.error;
  return handle("POST /api/recipes/scan", async () => {
    if (!canReadPhotos()) return fail("Reading photos isn't set up on this server.", 503);
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("Send 1 to 5 photos.", 400);

    if (
      (await isRateLimited(`scan:${auth.userId}`, PER_USER_DAILY, DAY)) ||
      (await isRateLimited(`scan-ip:${clientIp(req.headers)}`, PER_ADDRESS_DAILY, DAY))
    ) {
      return fail("You've reached today's limit for reading photos with Claude.", 429);
    }
    if (await isRateLimited("scan-everyone", EVERYONE_MONTHLY, 30 * DAY)) {
      return fail("Dinner Table has reached its limit for reading photos with Claude.", 429);
    }

    let recipe;
    try {
      recipe = await readRecipePhotos(parsed.data.pages);
    } catch (err) {
      // Only the message, so nothing from the photos is logged
      console.error("POST /api/recipes/scan couldn't read:", err instanceof Error ? err.message : "unknown error");
      return fail("Claude couldn't read that photo.", 502);
    }
    return recipe ? NextResponse.json(recipe) : fail("Claude couldn't find a recipe in that photo.", 422);
  });
}
