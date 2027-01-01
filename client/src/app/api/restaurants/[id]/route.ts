import { NextRequest, NextResponse } from "next/server";
import { fail, handle } from "@/lib/api-route";
import { connectDB } from "@/lib/mongodb";
import { Restaurant } from "@/models/Restaurant";
import { MealHistory } from "@/models/MealHistory";
import { restaurantSchema } from "@/lib/validations";
import { requirePlanId, isValidId } from "@/lib/session";

// GET /api/restaurants/[id]
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("GET /api/restaurants/[id]", async () => {
    await connectDB();
    const { id } = await params;
    if (!isValidId(id)) return fail("Not found", 404);
    const restaurant = await Restaurant.findOne({ _id: id, userId: auth.planId });
    if (!restaurant) return fail("Not found", 404);
    return NextResponse.json(restaurant);
  });
}

// PUT /api/restaurants/[id]
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("PUT /api/restaurants/[id]", async () => {
    await connectDB();
    const { id } = await params;
    if (!isValidId(id)) return fail("Not found", 404);
    const parsed = restaurantSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("Something in this restaurant is missing, too long or not valid.", 400);
    const restaurant = await Restaurant.findOneAndUpdate(
      { _id: id, userId: auth.planId },
      parsed.data,
      { new: true }
    );
    if (!restaurant) return fail("Not found", 404);
    return NextResponse.json(restaurant);
  });
}

// DELETE /api/restaurants/[id] — returns what was removed, for restore/route.ts
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("DELETE /api/restaurants/[id]", async () => {
    await connectDB();
    const { id } = await params;
    if (!isValidId(id)) return fail("Not found", 404);
    const deleted = await Restaurant.findOneAndDelete({ _id: id, userId: auth.planId });
    if (!deleted) return fail("Not found", 404);
    const visits = await MealHistory.find({ restaurantId: id, userId: auth.planId });
    // Keep the "Eat Out" meal, just without a place
    await MealHistory.updateMany({ restaurantId: id, userId: auth.planId }, { restaurantId: null });
    return NextResponse.json({ restaurant: deleted, visitDates: visits.map((m) => m.date) });
  });
}
