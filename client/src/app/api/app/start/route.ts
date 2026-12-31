import { NextRequest, NextResponse } from "next/server";
import { fail, handle } from "@/lib/api-route";
import { createToken, NEVER_EXPIRES } from "@/lib/app-tokens";
import { clientPromise } from "@/lib/mongodb";
import { clientIp, isRateLimited } from "@/lib/rate-limit";
import { seedNewUser } from "@/lib/seed-user";
import { accountSchema } from "@/lib/validations";

// POST /api/app/start — the iOS app starts a plan with only a name. There's no email or password, so
// the token returned here is the only way back in; the app backs it up in iCloud Keychain.
export async function POST(req: NextRequest) {
  return handle("POST /api/app/start", async () => {
    if (await isRateLimited(`app-start:${clientIp(req.headers)}`, 10, 60 * 60 * 1000)) {
      return fail("Too many new plans. Try again in an hour.", 429);
    }
    const parsed = accountSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(parsed.error.issues[0].message, 400);

    const db = (await clientPromise).db();
    const { insertedId } = await db
      .collection("users")
      .insertOne({ name: parsed.data.name, createdAt: new Date() });
    const id = insertedId.toString();
    await seedNewUser(db, id);
    return NextResponse.json({ id, token: await createToken(id, NEVER_EXPIRES) }, { status: 201 });
  });
}
