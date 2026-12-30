import { NextRequest, NextResponse } from "next/server";
import { fail, handle } from "@/lib/api-route";
import { removeMember } from "@/lib/household";
import { requireUserId } from "@/lib/session";

// DELETE /api/household/members/[id] — leave a plan, or remove someone from yours
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUserId();
  if (auth.error) return auth.error;
  return handle("DELETE /api/household/members/[id]", async () =>
    (await removeMember(auth.userId, (await params).id))
      ? new NextResponse(null, { status: 204 })
      : fail("Not found", 404)
  );
}
