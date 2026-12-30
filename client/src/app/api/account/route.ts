import { NextRequest, NextResponse } from "next/server";
import { clientPromise } from "@/lib/mongodb";
import { requireUserId } from "@/lib/session";
import { accountSchema } from "@/lib/validations";
import { ObjectId } from "mongodb";
import { connectDB } from "@/lib/mongodb";
import { Recipe } from "@/models/Recipe";
import { Restaurant } from "@/models/Restaurant";
import { MealHistory } from "@/models/MealHistory";
import { ShoppingList } from "@/models/ShoppingList";
import { planMembers } from "@/lib/household";
import { planIdFor } from "@/lib/session";

// PATCH /api/account — update name
export async function PATCH(req: NextRequest) {
  const auth = await requireUserId();
  if (auth.error) return auth.error;

  try {
    const parsed = accountSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const db = (await clientPromise).db();
    await db.collection("users").updateOne(
      { _id: new ObjectId(auth.userId) },
      { $set: { name: parsed.data.name } }
    );

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("PATCH /api/account error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// DELETE /api/account — delete the account and its data; a plan others still share stays with them
export async function DELETE() {
  const auth = await requireUserId();
  if (auth.error) return auth.error;

  try {
    await connectDB();
    const db = (await clientPromise).db();

    const { userId } = auth;
    const _id = new ObjectId(userId);

    // The account's own plan, plus a joined one if its owner is gone and this is the last person on it
    const plans = [...new Set([userId, (await planIdFor(userId)) ?? userId])];
    const unused: string[] = [];
    for (const planId of plans) {
      const others = (await planMembers(planId)).filter((member) => !member._id.equals(_id));
      if (others.length === 0) unused.push(planId);
    }

    await Promise.all([
      ...[Recipe, Restaurant, MealHistory, ShoppingList].map((model: { deleteMany: (f: object) => PromiseLike<unknown> }) =>
        model.deleteMany({ userId: { $in: unused } })
      ),
      db.collection("householdInvites").deleteMany({ invitedBy: userId }),
      ...["appTokens", "appCodes"].map((name) => db.collection(name).deleteMany({ userId })),
      ...["accounts", "sessions"].map((name) => db.collection(name).deleteMany({ userId: _id })),
      db.collection("users").deleteOne({ _id }),
    ]);

    return new NextResponse(null, { status: 204 });
  } catch (err) {
    console.error("DELETE /api/account error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
