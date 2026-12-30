import { NextResponse } from "next/server";
import { handle } from "@/lib/api-route";
import { getHousehold } from "@/lib/household";
import { requireUserId } from "@/lib/session";

// GET /api/household — everyone who shares your plan, you included
export async function GET() {
  const auth = await requireUserId();
  if (auth.error) return auth.error;
  return handle("GET /api/household", async () => NextResponse.json(await getHousehold(auth.userId)));
}
