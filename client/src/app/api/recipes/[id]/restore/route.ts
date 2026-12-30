import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { Recipe } from "@/models/Recipe";
import { MealHistory } from "@/models/MealHistory";
import { requirePlanId, isValidId } from "@/lib/session";
import { deletedRecipeSchema } from "@/lib/validations";

// POST /api/recipes/[id]/restore — undo a delete, given what the delete returned
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  try {
    const { id } = await params;
    if (!isValidId(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const parsed = deletedRecipeSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    await connectDB();
    const { recipe, meals, leftoversDates } = parsed.data;
    const userId = auth.planId;

    if (await Recipe.exists({ _id: id })) {
      return NextResponse.json({ error: "Recipe already exists" }, { status: 409 });
    }
    await Recipe.create({ ...recipe, _id: id, userId });

    // Leave any day that has been planned again since
    if (meals.length > 0) {
      await MealHistory.bulkWrite(
        meals.map(({ date, locked }) => ({
          updateOne: {
            filter: { date, userId },
            update: { $setOnInsert: { recipeId: id, restaurantId: null, leftoversOfId: null, locked } },
            upsert: true,
          },
        }))
      );
    }
    const leftovers = await Recipe.findOne({ userId, isLeftovers: true });
    if (leftovers && leftoversDates.length > 0) {
      await MealHistory.updateMany(
        { userId, date: { $in: leftoversDates }, recipeId: String(leftovers._id), leftoversOfId: null },
        { leftoversOfId: id }
      );
    }
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    console.error("POST /api/recipes/[id]/restore error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
