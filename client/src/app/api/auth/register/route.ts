import { NextRequest, NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { fail, handle } from "@/lib/api-route";
import { clientPromise } from "@/lib/mongodb";
import { seedNewUser } from "@/lib/seed-user";
import { clientIp, isRateLimited } from "@/lib/rate-limit";
import { registerSchema } from "@/lib/validations";

// POST /api/auth/register — create a new email/password account
export async function POST(req: NextRequest) {
  return handle("POST /api/auth/register", async () => {
    if (await isRateLimited(`register:${clientIp(req.headers)}`, 5, 60 * 1000)) {
      return fail("Too many attempts. Try again in a minute.", 429);
    }

    const parsed = registerSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(parsed.error.issues[0].message, 400);
    const { email, password, name } = parsed.data;

    const db = (await clientPromise).db();
    const existing = await db.collection("users").findOne({ email });
    if (existing) return fail("Email already in use", 409);

    const result = await db.collection("users").insertOne({
      email,
      password: await hash(password, 12),
      name: name || email.split("@")[0],
      emailVerified: null,
      createdAt: new Date(),
    });

    await seedNewUser(db, result.insertedId.toString());

    return NextResponse.json({ success: true }, { status: 201 });
  });
}
