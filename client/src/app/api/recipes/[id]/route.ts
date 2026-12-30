import { NextRequest, NextResponse } from "next/server";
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
  try {
    await connectDB();
    const { id } = await params;
    if (!isValidId(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const recipe = await Recipe.findOne({ _id: id, userId: auth.planId });
    if (!recipe) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(recipe);
  } catch (err) {
    console.error("GET /api/recipes/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT /api/recipes/[id]
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  try {
    await connectDB();
    const { id } = await params;
    if (!isValidId(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const body = await req.json();
    const parsed = recipeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const recipe = await Recipe.findOneAndUpdate(
      { _id: id, userId: auth.planId },
      parsed.data,
      { new: true }
    );
    if (!recipe) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(recipe);
  } catch (err) {
    console.error("PUT /api/recipes/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/recipes/[id] — returns what was removed, for restore/route.ts
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  try {
    await connectDB();
    const { id } = await params;
    if (!isValidId(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const recipe = await Recipe.findOne({ _id: id, userId: auth.planId });
    if (!recipe) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (recipe.isEatOut || recipe.isLeftovers) return NextResponse.json({ error: "This system recipe cannot be deleted" }, { status: 400 });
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
  } catch (err) {
    console.error("DELETE /api/recipes/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
