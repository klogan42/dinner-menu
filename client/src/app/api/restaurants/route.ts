import { NextRequest, NextResponse } from "next/server";
import { fail, handle } from "@/lib/api-route";
import { connectDB } from "@/lib/mongodb";
import { Restaurant } from "@/models/Restaurant";
import { restaurantSchema } from "@/lib/validations";
import { requirePlanId } from "@/lib/session";

// GET /api/restaurants
export async function GET() {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("GET /api/restaurants", async () => {
    await connectDB();
    const restaurants = await Restaurant.find({ userId: auth.planId }).sort({ createdAt: -1 });
    return NextResponse.json(restaurants);
  });
}

// POST /api/restaurants
export async function POST(req: NextRequest) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("POST /api/restaurants", async () => {
    await connectDB();
    const parsed = restaurantSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("Something in this restaurant is missing, too long or not valid.", 400);
    const restaurant = await Restaurant.create({ ...parsed.data, userId: auth.planId });
    return NextResponse.json(restaurant, { status: 201 });
  });
}
