import { NextRequest, NextResponse } from "next/server";
import { fail, handle } from "@/lib/api-route";
import { connectDB } from "@/lib/mongodb";
import { Recipe } from "@/models/Recipe";
import { recipeSchema } from "@/lib/validations";
import { requirePlanId } from "@/lib/session";

// GET /api/recipes
export async function GET() {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("GET /api/recipes", async () => {
    await connectDB();
    const recipes = await Recipe.find({ userId: auth.planId }).sort({ createdAt: -1 });
    return NextResponse.json(recipes);
  });
}

// POST /api/recipes
export async function POST(req: NextRequest) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("POST /api/recipes", async () => {
    await connectDB();
    const parsed = recipeSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("Something in this recipe is missing, too long or not valid.", 400);
    const recipe = await Recipe.create({ ...parsed.data, userId: auth.planId });
    return NextResponse.json(recipe, { status: 201 });
  });
}
