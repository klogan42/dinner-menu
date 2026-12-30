import { NextRequest, NextResponse } from "next/server";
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
  try {
    await connectDB();
    const { id } = await params;
    if (!isValidId(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const restaurant = await Restaurant.findOne({ _id: id, userId: auth.planId });
    if (!restaurant) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(restaurant);
  } catch (err) {
    console.error("GET /api/restaurants/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT /api/restaurants/[id]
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
    const parsed = restaurantSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const restaurant = await Restaurant.findOneAndUpdate(
      { _id: id, userId: auth.planId },
      parsed.data,
      { new: true }
    );
    if (!restaurant) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(restaurant);
  } catch (err) {
    console.error("PUT /api/restaurants/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/restaurants/[id] — returns what was removed, for restore/route.ts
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
    const deleted = await Restaurant.findOneAndDelete({ _id: id, userId: auth.planId });
    if (!deleted) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const visits = await MealHistory.find({ restaurantId: id, userId: auth.planId });
    // Keep the "Eat Out" meal, just without a place
    await MealHistory.updateMany({ restaurantId: id, userId: auth.planId }, { restaurantId: null });
    return NextResponse.json({ restaurant: deleted, visitDates: visits.map((m) => m.date) });
  } catch (err) {
    console.error("DELETE /api/restaurants/[id] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
