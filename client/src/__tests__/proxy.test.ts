import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

// Run the proxy's own handler, with no signed-in user.
vi.mock("@/lib/auth", () => ({ auth: (handler: unknown) => handler }));

import proxy from "@/proxy";

const run = (path: string) =>
  (proxy as unknown as (req: NextRequest) => Response | undefined)(
    new NextRequest(`http://localhost${path}`)
  );

describe("proxy without a session", () => {
  it("lets the API-key endpoint check its own key", () => {
    expect(run("/api/planner/current-week")).toBeUndefined();
  });

  it.each(["/recipes", "/api/recipes", "/api/planner/other"])("still redirects %s", (path) => {
    expect(run(path)?.status).toBe(307);
  });
});
