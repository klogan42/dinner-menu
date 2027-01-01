import { NextResponse } from "next/server";
import { handle } from "@/lib/api-route";
import { connectDB } from "@/lib/mongodb";
import { MealHistory } from "@/models/MealHistory";
import { requirePlanId } from "@/lib/session";

// GET /api/restaurants/visits — returns { [restaurantId]: string[] } (dates visited, newest first)
export async function GET() {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("GET /api/restaurants/visits", async () => {
    await connectDB();
    const entries = await MealHistory.find({
      userId: auth.planId,
      restaurantId: { $ne: null, $exists: true },
    }).sort({ date: -1 });

    const result: Record<string, string[]> = {};
    for (const e of entries) {
      if (!e.restaurantId) continue;
      if (!result[e.restaurantId]) result[e.restaurantId] = [];
      result[e.restaurantId].push(e.date);
    }

    return NextResponse.json(result);
  });
}
