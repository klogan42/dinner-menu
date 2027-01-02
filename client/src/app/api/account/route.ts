import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { fail, handle } from "@/lib/api-route";
import { planMembers } from "@/lib/household";
import { clientPromise, connectDB } from "@/lib/mongodb";
import { planIdFor, requireUserId } from "@/lib/session";
import { accountSchema } from "@/lib/validations";
import { MealHistory } from "@/models/MealHistory";
import { Recipe } from "@/models/Recipe";
import { Restaurant } from "@/models/Restaurant";
import { ShoppingList } from "@/models/ShoppingList";

// GET /api/account — name and email, which the website has in its session, for the iOS app
export async function GET() {
  const auth = await requireUserId();
  if (auth.error) return auth.error;

  return handle("GET /api/account", async () => {
    const db = (await clientPromise).db();
    const user = await db
      .collection("users")
      .findOne({ _id: new ObjectId(auth.userId) }, { projection: { name: 1, email: 1 } });
    if (!user) return fail("Not found", 404);
    return NextResponse.json({ name: user.name ?? null, email: user.email ?? null });
  });
}

// PATCH /api/account — update name
export async function PATCH(req: NextRequest) {
  const auth = await requireUserId();
  if (auth.error) return auth.error;

  return handle("PATCH /api/account", async () => {
    const parsed = accountSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(parsed.error.issues[0].message, 400);

    const db = (await clientPromise).db();
    await db.collection("users").updateOne(
      { _id: new ObjectId(auth.userId) },
      { $set: { name: parsed.data.name } }
    );

    return NextResponse.json({ success: true });
  });
}

// DELETE /api/account — delete the account and its data; a plan others still share stays with them
export async function DELETE() {
  const auth = await requireUserId();
  if (auth.error) return auth.error;

  return handle("DELETE /api/account", async () => {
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
  });
}
