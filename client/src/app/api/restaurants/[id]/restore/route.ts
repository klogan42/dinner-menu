import { NextRequest, NextResponse } from "next/server";
import { fail, handle } from "@/lib/api-route";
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
  return handle("POST /api/restaurants/[id]/restore", async () => {
    const { id } = await params;
    if (!isValidId(id)) return fail("Not found", 404);
    const parsed = deletedRestaurantSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("This restaurant couldn't be restored.", 400);
    await connectDB();
    const { restaurant, visitDates } = parsed.data;
    const userId = auth.planId;

    if (await Restaurant.exists({ _id: id })) return fail("Restaurant already exists", 409);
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
  });
}
