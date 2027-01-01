import { NextRequest, NextResponse } from "next/server";
import { fail, handle } from "@/lib/api-route";
import { connectDB } from "@/lib/mongodb";
import { MealHistory } from "@/models/MealHistory";
import { mealChangesSchema, mealHistoryQuerySchema } from "@/lib/validations";
import { requirePlanId } from "@/lib/session";
import { MealHistoryEntry } from "@/lib/types";

// GET /api/mealhistory?year=2026&month=3
export async function GET(req: NextRequest) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("GET /api/mealhistory", async () => {
    await connectDB();
    const { searchParams } = req.nextUrl;
    const parsed = mealHistoryQuerySchema.safeParse({
      year: searchParams.get("year"),
      month: searchParams.get("month"),
    });

    if (!parsed.success) return fail("Valid year and month required", 400);

    const { year, month } = parsed.data;
    const lastDay = new Date(year, month, 0).getDate();
    const from = `${year}-${String(month).padStart(2, "0")}-01`;
    const to = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

    const entries = await MealHistory.find({
      userId: auth.planId,
      date: { $gte: from, $lte: to },
    });

    const result: Record<string, MealHistoryEntry> = {};
    for (const e of entries) {
      result[e.date] = {
        recipeId: e.recipeId,
        ...(e.restaurantId ? { restaurantId: e.restaurantId } : {}),
        ...(e.leftoversOfId ? { leftoversOfId: e.leftoversOfId } : {}),
        ...(e.locked ? { locked: true } : {}),
      };
    }

    return NextResponse.json(result);
  });
}

// PUT /api/mealhistory — set or clear the meals for one or more dates
export async function PUT(req: NextRequest) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("PUT /api/mealhistory", async () => {
    const parsed = mealChangesSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("These meal changes aren't valid.", 400);
    await connectDB();
    await MealHistory.bulkWrite(
      parsed.data.changes.map(({ date, recipeId, restaurantId, leftoversOfId, locked }) => {
        const filter = { date, userId: auth.planId };
        if (recipeId === null) return { deleteOne: { filter } };
        const meal = {
          recipeId,
          restaurantId: restaurantId ?? null,
          leftoversOfId: leftoversOfId ?? null,
          ...(locked === undefined ? {} : { locked }),
        };
        return { updateOne: { filter, update: { $set: meal }, upsert: true } };
      })
    );
    return new NextResponse(null, { status: 204 });
  });
}
