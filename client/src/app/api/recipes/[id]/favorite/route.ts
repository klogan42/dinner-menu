import { NextRequest, NextResponse } from "next/server";
import { fail, handle } from "@/lib/api-route";
import { connectDB } from "@/lib/mongodb";
import { Recipe } from "@/models/Recipe";
import { requirePlanId, isValidId } from "@/lib/session";

// PATCH /api/recipes/[id]/favorite — toggle isFavorite
export async function PATCH(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("PATCH /api/recipes/[id]/favorite", async () => {
    await connectDB();
    const { id } = await params;
    if (!isValidId(id)) return fail("Not found", 404);
    const recipe = await Recipe.findOne({ _id: id, userId: auth.planId });
    if (!recipe) return fail("Not found", 404);
    recipe.isFavorite = !recipe.isFavorite;
    await recipe.save();
    return NextResponse.json(recipe);
  });
}
