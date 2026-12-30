import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Recipe } from "@/models/Recipe";
import { Restaurant } from "@/models/Restaurant";
import { MealHistory } from "@/models/MealHistory";
import { requirePlanId, isValidId } from "@/lib/session";
import { deletedRestaurantSchema } from "@/lib/validations";

// POST /api/restaurants/[id]/restore — undo a delete, given what the delete returned
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  try {
    const { id } = await params;
    if (!isValidId(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const parsed = deletedRestaurantSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    await connectDB();
    const { restaurant, visitDates } = parsed.data;
    const userId = auth.planId;

    if (await Restaurant.exists({ _id: id })) {
      return NextResponse.json({ error: "Restaurant already exists" }, { status: 409 });
    }
    await Restaurant.create({ ...restaurant, _id: id, userId });

    // Leave any day that has been changed since
    const eatOut = await Recipe.findOne({ userId, isEatOut: true });
    if (eatOut && visitDates.length > 0) {
      await MealHistory.updateMany(
        { userId, date: { $in: visitDates }, recipeId: String(eatOut._id), restaurantId: null },
        { restaurantId: id }
      );
    }
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    console.error("POST /api/restaurants/[id]/restore error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
