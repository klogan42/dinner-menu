import { NextRequest, NextResponse } from "next/server";
import { fail, handle } from "@/lib/api-route";
import { connectDB } from "@/lib/mongodb";
import { ShoppingList, IShoppingList } from "@/models/ShoppingList";
import { requirePlanId } from "@/lib/session";
import { customKey, itemPrefix } from "@/lib/shopping";
import { getShoppingState } from "@/lib/shopping-store";
import { shoppingActionSchema } from "@/lib/validations";

const MAX_ENTRIES = 500;
// GET /api/shopping-list — ticks and typed-in items; the client adds what the meal plan needs
export async function GET() {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("GET /api/shopping-list", async () => {
    await connectDB();
    return NextResponse.json(await getShoppingState(auth.planId));
  });
}

// PATCH /api/shopping-list — apply one change, so two people shopping don't undo each other
export async function PATCH(req: NextRequest) {
  const auth = await requirePlanId();
  if (auth.error) return auth.error;
  return handle("PATCH /api/shopping-list", async () => {
    const parsed = shoppingActionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail("This shopping list change isn't valid.", 400);
    await connectDB();
    const action = parsed.data;
    const filter = { userId: auth.planId };
    const upsert = { upsert: true };

    switch (action.type) {
      case "check": {
        // Names in keys hold only letters, digits and spaces, but the key comes from the client
        const prefix = itemPrefix(action.key)?.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
        await ShoppingList.updateOne(filter, { $pull: { checked: { key: prefix ? { $regex: `^${prefix}` } : action.key } } });
        if (action.checked) {
          const entry = { key: action.key, at: new Date() };
          await ShoppingList.updateOne(filter, { $push: { checked: { $each: [entry], $slice: -MAX_ENTRIES } } }, upsert);
        }
        break;
      }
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
  });
}
