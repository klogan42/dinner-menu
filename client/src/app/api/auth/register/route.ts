import { NextRequest, NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { clientPromise } from "@/lib/mongodb";
import { seedNewUser } from "@/lib/seed-user";
import { clientIp, isRateLimited } from "@/lib/rate-limit";
import { registerSchema } from "@/lib/validations";

// POST /api/auth/register — create a new email/password account
export async function POST(req: NextRequest) {
  try {
    if (await isRateLimited(`register:${clientIp(req.headers)}`, 5, 60 * 1000)) {
      return NextResponse.json({ error: "Too many attempts. Try again in a minute." }, { status: 429 });
    }

    const parsed = registerSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }
    const { email, password, name } = parsed.data;

    const db = (await clientPromise).db();
    const existing = await db.collection("users").findOne({ email });
    if (existing) {
      return NextResponse.json({ error: "Email already in use" }, { status: 409 });
    }

    const result = await db.collection("users").insertOne({
      email,
      password: await hash(password, 12),
      name: name || email.split("@")[0],
      emailVerified: null,
      createdAt: new Date(),
    });

    await seedNewUser(db, result.insertedId.toString());

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (err) {
    console.error("POST /api/auth/register error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
