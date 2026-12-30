import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fail, handle } from "@/lib/api-route";
import { fetchPage } from "@/lib/fetch-page";
import { isRateLimited } from "@/lib/rate-limit";
import { extractRecipe } from "@/lib/recipe-import";
import { requireUserId } from "@/lib/session";

// POST /api/recipes/import — read a recipe from a web page; nothing is saved
export async function POST(req: NextRequest) {
  const auth = await requireUserId();
  if (auth.error) return auth.error;
  return handle("POST /api/recipes/import", async () => {
    const parsed = z
      .object({ url: z.url({ protocol: /^https?$/ }).max(2000) })
      .safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("Enter a full web address, starting with https://", 400);
    if (await isRateLimited(`import:${auth.userId}`, 20, 10 * 60 * 1000)) {
      return fail("Too many imports. Try again in a few minutes.", 429);
    }

    let page;
    try {
      page = await fetchPage(parsed.data.url);
    } catch {
      return fail("Couldn't open that page. Some sites block imports; you can still paste the ingredients.", 422);
    }
    const recipe = extractRecipe(page.html, page.url);
    return recipe
      ? NextResponse.json(recipe)
      : fail("Couldn't find a recipe on that page. You can still paste the ingredients.", 422);
  });
}
