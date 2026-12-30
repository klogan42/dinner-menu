import { describe, it, expect, vi, beforeEach } from "vitest";

type Token = Record<string, unknown>;
type Config = { callbacks: { jwt: (args: Record<string, unknown>) => Promise<Token> } };
type Authorize = (credentials: Record<string, unknown>, request: Request) => Promise<unknown>;

const state = vi.hoisted(() => ({
  config: undefined as unknown,
  authorize: undefined as unknown,
  findOne: vi.fn(),
  compare: vi.fn(),
  limited: vi.fn(),
  seedNewUser: vi.fn(),
}));

vi.mock("next-auth", () => ({
  CredentialsSignin: class extends Error {},
  default: (config: unknown) => {
    state.config = config;
    return {};
  },
}));
vi.mock("next-auth/providers/google", () => ({ default: () => ({}) }));
vi.mock("next-auth/providers/credentials", () => ({
  default: (options: { authorize: unknown }) => {
    state.authorize = options.authorize;
    return {};
  },
}));
vi.mock("@auth/mongodb-adapter", () => ({ MongoDBAdapter: () => ({}) }));
vi.mock("bcryptjs", () => ({ default: { compare: state.compare } }));
vi.mock("@/lib/seed-user", () => ({ seedNewUser: state.seedNewUser }));
vi.mock("@/lib/rate-limit", () => ({ isRateLimited: state.limited, clientIp: () => "ip" }));
vi.mock("@/lib/mongodb", () => ({
  clientPromise: Promise.resolve({ db: () => ({ collection: () => ({ findOne: state.findOne }) }) }),
}));

import "@/lib/auth";

const id = "0123456789abcdef01234567";
const jwt = (args: Record<string, unknown>) => (state.config as Config).callbacks.jwt(args);
const signIn = (credentials: Record<string, unknown>) =>
  (state.authorize as Authorize)(credentials, new Request("http://localhost"));

beforeEach(() => {
  vi.clearAllMocks();
  state.limited.mockResolvedValue(false);
  state.findOne.mockResolvedValue({ _id: id, email: "sam@example.test", name: "Sam", password: "hash" });
  state.compare.mockResolvedValue(true);
});

describe("jwt", () => {
  it("adds the built-in recipes on sign-in, including for Google accounts", async () => {
    expect((await jwt({ token: {}, user: { id } })).id).toBe(id);
    expect(state.seedNewUser).toHaveBeenCalledWith(expect.anything(), id);
  });

  it("picks up a changed name on refresh", async () => {
    const token = await jwt({ token: { id, name: "Old Name" }, trigger: "update" });
    expect(token.name).toBe("Sam");
  });
});

describe("password sign-in", () => {
  it("accepts the right password and rejects the wrong one", async () => {
    expect(await signIn({ email: " Sam@Example.test", password: "right" })).toMatchObject({ id });
    expect(state.findOne).toHaveBeenCalledWith({ email: "sam@example.test" });
    state.compare.mockResolvedValue(false);
    expect(await signIn({ email: "sam@example.test", password: "wrong" })).toBeNull();
  });

  it("stops checking passwords after too many attempts", async () => {
    state.limited.mockResolvedValue(true);
    await expect(signIn({ email: "sam@example.test", password: "x" })).rejects.toMatchObject({
      code: "too_many_attempts",
    });
    expect(state.compare).not.toHaveBeenCalled();
  });
});
