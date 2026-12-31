import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

// Run the proxy's own handler, with no signed-in user.
vi.mock("@/lib/auth", () => ({ auth: (handler: unknown) => handler }));

import proxy, { config } from "@/proxy";

const run = (path: string) =>
  (proxy as unknown as (req: NextRequest) => Response | undefined)(
    new NextRequest(`http://localhost${path}`)
  );

describe("proxy without a session", () => {
  it.each(["/api/planner/current-week", "/api/recipes", "/join/abc", "/"])("lets %s through", (path) => {
    expect(run(path)).toBeUndefined();
  });

  it.each(["/recipes", "/shopping", "/account"])("sends %s to the landing page", (path) => {
    expect(run(path)?.headers.get("location")).toBe("http://localhost/");
  });

  it("asks the iOS app's sheet to sign in, then comes back", () => {
    expect(run("/app/connect?challenge=abc")?.headers.get("location")).toBe(
      "http://localhost/signin?next=%2Fapp%2Fconnect%3Fchallenge%3Dabc"
    );
  });

  it("leaves icons alone but still covers pages", () => {
    const covers = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);
    expect(["/icon.svg", "/apple-icon", "/icons/icon-192.png"].filter(covers)).toEqual([]);
    expect(["/recipes", "/shopping", "/account"].every(covers)).toBe(true);
  });
});
