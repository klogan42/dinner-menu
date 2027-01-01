import { NextRequest, NextResponse } from "next/server";
import { handle } from "@/lib/api-route";
import { connectDB } from "@/lib/mongodb";
import { MealHistory } from "@/models/MealHistory";
import { requirePlanId } from "@/lib/session";

// GET /api/recipes/[id]/history — all dates this recipe was cooked
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("GET /api/recipes/[id]/history", async () => {
    await connectDB();
    const { id } = await params;

    const entries = await MealHistory.find({ recipeId: id, userId: auth.planId })
      .sort({ date: -1 })
      .lean();

    const dates = entries.map((e) => ({
      date: e.date,
      restaurantId: e.restaurantId || null,
    }));

    return NextResponse.json(dates);
  });
}
