import { NextResponse } from "next/server";
import { handle } from "@/lib/api-route";
import { connectDB } from "@/lib/mongodb";
import { MealHistory } from "@/models/MealHistory";
import { requirePlanId } from "@/lib/session";

// GET /api/recipes/cooked — returns { [recipeId]: string[] } (dates cooked, newest first)
export async function GET() {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("GET /api/recipes/cooked", async () => {
    await connectDB();
    const entries = await MealHistory.find({
      recipeId: { $exists: true },
      userId: auth.planId,
    })
      .sort({ date: -1 })
      .lean();

    const result: Record<string, string[]> = {};
    for (const e of entries) {
      if (!e.recipeId) continue;
      if (!result[e.recipeId]) result[e.recipeId] = [];
      result[e.recipeId].push(e.date);
    }

    return NextResponse.json(result);
  });
}
