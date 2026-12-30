import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongodb";
import { ShoppingList, IShoppingList } from "@/models/ShoppingList";
import { requirePlanId } from "@/lib/session";
import { customKey } from "@/lib/shopping";
import { getShoppingState } from "@/lib/shopping-store";
import { shoppingActionSchema } from "@/lib/validations";

const MAX_ENTRIES = 500;
// GET /api/shopping-list — ticks and typed-in items; the client adds what the meal plan needs
export async function GET() {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  try {
    await connectDB();
    return NextResponse.json(await getShoppingState(auth.planId));
  } catch (err) {
    console.error("GET /api/shopping-list error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PATCH /api/shopping-list — apply one change, so two people shopping don't undo each other
export async function PATCH(req: NextRequest) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  try {
    const parsed = shoppingActionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    await connectDB();
    const action = parsed.data;
    const filter = { userId: auth.planId };
    const upsert = { upsert: true };

    switch (action.type) {
      case "check":
        await ShoppingList.updateOne(filter, { $pull: { checked: { key: action.key } } });
        if (action.checked) {
          const entry = { key: action.key, at: new Date() };
          await ShoppingList.updateOne(filter, { $push: { checked: { $each: [entry], $slice: -MAX_ENTRIES } } }, upsert);
        }
        break;
      case "add": {
        const item = { id: action.id, name: action.name };
        // Sent again after a lost connection, it must not be added twice
        await ShoppingList.updateOne(filter, { $pull: { items: { id: action.id } } });
        await ShoppingList.updateOne(filter, { $push: { items: { $each: [item], $slice: -MAX_ENTRIES } } }, upsert);
        break;
      }
      case "remove":
        await ShoppingList.updateOne(filter, {
          $pull: { items: { id: action.id }, checked: { key: customKey(action.id) } },
        });
        break;
      case "reset": {
        const list = await ShoppingList.findOne(filter).lean<IShoppingList>();
        const bought = (list?.checked ?? [])
          .filter((c) => c.key.startsWith(customKey("")))
          .map((c) => c.key.slice(customKey("").length));
        await ShoppingList.updateOne(filter, { $set: { checked: [] }, $pull: { items: { id: { $in: bought } } } });
        break;
      }
    }
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    console.error("PATCH /api/shopping-list error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
