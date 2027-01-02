import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fail, handle } from "@/lib/api-route";
import { connectDB } from "@/lib/mongodb";
import { daysAgo, isRealRecipe, nextDateKeys } from "@/lib/meals";
import { loadMeals } from "@/lib/plan";
import { requirePlanId } from "@/lib/session";
import { AISLES, TICK_DAYS, shoppingListFor } from "@/lib/shopping";
import { getShoppingState } from "@/lib/shopping-store";
import { dateParamSchema } from "@/lib/validations";

const querySchema = z.object({ from: dateParamSchema, days: z.coerce.number().int().min(1).max(31).default(7) });

// GET /api/plan?from=2026-03-01&days=7 — the meals and shopping list in one call, for the iOS app
export async function GET(req: NextRequest) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("GET /api/plan", async () => {
    const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!parsed.success) return fail("Valid from date required", 400);
    await connectDB();

    const [year, month, day] = parsed.data.from.split("-").map(Number);
    const from = new Date(year, month - 1, day);
    const dates = nextDateKeys(parsed.data.days, from);
    const withPast = [...nextDateKeys(TICK_DAYS, daysAgo(TICK_DAYS, from)), ...dates];
    const [meals, shopping] = await Promise.all([loadMeals(auth.planId, withPast), getShoppingState(auth.planId)]);

    const days = withPast.flatMap((date) => {
      const recipe = meals.get(date)?.recipe;
      return recipe && isRealRecipe(recipe) ? [{ date, ingredients: recipe.ingredients }] : [];
    });
    const items = shoppingListFor(days, dates[0], shopping);
    return NextResponse.json({
      days: dates.map((date) => ({ date, meal: meals.get(date) ?? null })),
      shopping: AISLES.map((aisle) => ({ aisle, items: items.filter((i) => i.aisle === aisle) })).filter(
        (group) => group.items.length > 0
      ),
    });
  });
}
