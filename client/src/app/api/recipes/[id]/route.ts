import { NextRequest, NextResponse } from "next/server";
import { fail, handle } from "@/lib/api-route";
import { connectDB } from "@/lib/mongodb";
import { Recipe } from "@/models/Recipe";
import { MealHistory } from "@/models/MealHistory";
import { recipeSchema } from "@/lib/validations";
import { requirePlanId, isValidId } from "@/lib/session";

// GET /api/recipes/[id]
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("GET /api/recipes/[id]", async () => {
    await connectDB();
    const { id } = await params;
    if (!isValidId(id)) return fail("Not found", 404);
    const recipe = await Recipe.findOne({ _id: id, userId: auth.planId });
    if (!recipe) return fail("Not found", 404);
    return NextResponse.json(recipe);
  });
}

// PUT /api/recipes/[id]
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("PUT /api/recipes/[id]", async () => {
    await connectDB();
    const { id } = await params;
    if (!isValidId(id)) return fail("Not found", 404);
    const parsed = recipeSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("Something in this recipe is missing, too long or not valid.", 400);
    const recipe = await Recipe.findOneAndUpdate(
      { _id: id, userId: auth.planId },
      parsed.data,
      { new: true }
    );
    if (!recipe) return fail("Not found", 404);
    return NextResponse.json(recipe);
  });
}

// DELETE /api/recipes/[id] — returns what was removed, for restore/route.ts
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("DELETE /api/recipes/[id]", async () => {
    await connectDB();
    const { id } = await params;
    if (!isValidId(id)) return fail("Not found", 404);
    const recipe = await Recipe.findOne({ _id: id, userId: auth.planId });
    if (!recipe) return fail("Not found", 404);
    if (recipe.isEatOut || recipe.isLeftovers) return fail("This system recipe cannot be deleted", 400);
    const [meals, leftovers] = await Promise.all([
      MealHistory.find({ recipeId: id, userId: auth.planId }),
      MealHistory.find({ leftoversOfId: id, userId: auth.planId }),
    ]);
    await Recipe.findOneAndDelete({ _id: id, userId: auth.planId });
    await Promise.all([
      MealHistory.deleteMany({ recipeId: id, userId: auth.planId }),
      MealHistory.updateMany({ leftoversOfId: id, userId: auth.planId }, { leftoversOfId: null }),
    ]);
    return NextResponse.json({
      recipe,
      meals: meals.map((m) => ({ date: m.date, locked: m.locked ?? false })),
      leftoversDates: leftovers.map((m) => m.date),
    });
  });
}
