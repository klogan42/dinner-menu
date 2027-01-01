import { NextRequest, NextResponse } from "next/server";
import { fail, handle } from "@/lib/api-route";
import { connectDB } from "@/lib/mongodb";
import { Restaurant } from "@/models/Restaurant";
import { requirePlanId, isValidId } from "@/lib/session";

// PATCH /api/restaurants/[id]/favorite — toggle isFavorite
export async function PATCH(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("PATCH /api/restaurants/[id]/favorite", async () => {
    await connectDB();
    const { id } = await params;
    if (!isValidId(id)) return fail("Not found", 404);
    const restaurant = await Restaurant.findOne({ _id: id, userId: auth.planId });
    if (!restaurant) return fail("Not found", 404);
    restaurant.isFavorite = !restaurant.isFavorite;
    await restaurant.save();
    return NextResponse.json(restaurant);
  });
}
