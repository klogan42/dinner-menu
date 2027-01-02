import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const users = vi.hoisted(() => ({ findOne: vi.fn(), insertOne: vi.fn(), updateOne: vi.fn() }));
const limited = vi.hoisted(() => vi.fn());
const seedNewUser = vi.hoisted(() => vi.fn());

vi.mock("@/lib/mongodb", () => ({
  connectDB: vi.fn(),
  clientPromise: Promise.resolve({ db: () => ({ collection: () => users }) }),
}));
vi.mock("@/lib/session", () => ({ requireUserId: async () => ({ userId: "0123456789abcdef01234567" }) }));
vi.mock("@/lib/seed-user", () => ({ seedNewUser }));
vi.mock("@/lib/rate-limit", () => ({ isRateLimited: limited, clientIp: () => "ip" }));
vi.mock("bcryptjs", () => ({ hash: async () => "hashed" }));

import { POST as register } from "@/app/api/auth/register/route";
import { GET as getAccount, PATCH as updateAccount } from "@/app/api/account/route";

const request = (body: unknown) =>
  new NextRequest("http://localhost/api", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  limited.mockResolvedValue(false);
  users.findOne.mockResolvedValue(null);
  users.insertOne.mockResolvedValue({ insertedId: "u1" });
});

describe("POST /api/auth/register", () => {
  it("creates an account with a normalized email", async () => {
    const res = await register(request({ email: " Sam@Example.test ", password: "long enough", name: "" }));
    expect(res.status).toBe(201);
    expect(users.insertOne.mock.calls[0][0]).toMatchObject({ email: "sam@example.test", name: "sam", password: "hashed" });
    expect(seedNewUser).toHaveBeenCalled();
  });

  it.each([
    [{ email: { $ne: null }, password: "long enough" }, "Email and password required"],
    [{ email: "not-an-email", password: "long enough" }, "Enter a valid email address"],
    [{ email: "a@b.test", password: "short" }, "Password must be at least 8 characters"],
    [{ email: "a@b.test", password: "x".repeat(73) }, "Password must be 72 characters or fewer"],
    ["not json", "Email and password required"],
  ])("rejects %j", async (body, error) => {
    const res = await register(request(body));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(users.insertOne).not.toHaveBeenCalled();
  });

  it("refuses a taken email and too many attempts", async () => {
    users.findOne.mockResolvedValue({});
    const body = { email: "a@b.test", password: "long enough" };
    expect((await register(request(body))).status).toBe(409);
    limited.mockResolvedValue(true);
    expect((await register(request(body))).status).toBe(429);
  });
});

describe("GET /api/account", () => {
  it("returns only the name and email", async () => {
    users.findOne.mockResolvedValue({ name: "Sam", email: "sam@example.test", password: "hashed" });
    expect(await (await getAccount()).json()).toEqual({ name: "Sam", email: "sam@example.test" });
    // Plans started in the app with only a name have no email
    users.findOne.mockResolvedValue({ name: "Sam" });
    expect(await (await getAccount()).json()).toEqual({ name: "Sam", email: null });
    users.findOne.mockResolvedValue(null);
    expect((await getAccount()).status).toBe(404);
  });
});

describe("PATCH /api/account", () => {
  it("trims the name and rejects bad ones", async () => {
    expect((await updateAccount(request({ name: " Sam " }))).status).toBe(200);
    expect(users.updateOne.mock.calls[0][1]).toEqual({ $set: { name: "Sam" } });
    for (const name of ["  ", 5, "x".repeat(101)]) {
      expect((await updateAccount(request({ name }))).status).toBe(400);
    }
    expect(users.updateOne).toHaveBeenCalledTimes(1);
  });
});
