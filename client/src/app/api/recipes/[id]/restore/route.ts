import { NextRequest, NextResponse } from "next/server";
import { fail, handle } from "@/lib/api-route";
import { connectDB } from "@/lib/mongodb";
import { Recipe } from "@/models/Recipe";
import { MealHistory } from "@/models/MealHistory";
import { requirePlanId, isValidId } from "@/lib/session";
import { deletedRecipeSchema } from "@/lib/validations";

// POST /api/recipes/[id]/restore — undo a delete, given what the delete returned
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("POST /api/recipes/[id]/restore", async () => {
    const { id } = await params;
    if (!isValidId(id)) return fail("Not found", 404);
    const parsed = deletedRecipeSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("This recipe couldn't be restored.", 400);
    await connectDB();
    const { recipe, meals, leftoversDates } = parsed.data;
    const userId = auth.planId;

    if (await Recipe.exists({ _id: id })) return fail("Recipe already exists", 409);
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
  });
}
