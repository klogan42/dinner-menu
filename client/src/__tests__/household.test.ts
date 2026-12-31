import { describe, it, expect, vi, beforeEach } from "vitest";
import { ObjectId } from "mongodb";

type Doc = Record<string, unknown> & { _id: unknown };

// Just enough of MongoDB for these queries: equality, $gt, $ne, $set and $unset
const store = vi.hoisted(() => ({ data: {} as Record<string, Doc[]> }));
vi.mock("@/lib/session", () => ({ isValidId: (id: string) => /^[a-f0-9]{24}$/.test(id) }));
vi.mock("@/lib/mongodb", () => {
  const same = (a: unknown, b: unknown) => String(a) === String(b);
  const matches = (doc: Doc, filter: Record<string, unknown>) =>
    Object.entries(filter).every(([key, want]) => {
      const op = want as { $gt?: Date; $ne?: unknown };
      if (op?.$gt) return (doc[key] as Date) > op.$gt;
      if (op?.$ne) return !same(doc[key], op.$ne);
      return same(doc[key], want);
    });
  const collection = (name: string) => {
    const docs = () => (store.data[name] ??= []);
    const find = (filter: Record<string, unknown>) => docs().filter((d) => matches(d, filter));
    const remove = (filter: Record<string, unknown>, limit = Infinity) => {
      const gone = find(filter).slice(0, limit);
      store.data[name] = docs().filter((d) => !gone.includes(d));
      return gone[0] ?? null;
    };
    return {
      createIndex: async () => "ok",
      find: (filter: Record<string, unknown>) => ({ toArray: async () => find(filter) }),
      findOne: async (filter: Record<string, unknown>) => find(filter)[0] ?? null,
      countDocuments: async (filter: Record<string, unknown>) => find(filter).length,
      insertOne: async (doc: Doc) => void docs().push(doc),
      deleteMany: async (filter: Record<string, unknown>) => remove(filter),
      deleteOne: async (filter: Record<string, unknown>) => remove(filter, 1),
      findOneAndDelete: async (filter: Record<string, unknown>) => remove(filter, 1),
      updateOne: async (filter: Record<string, unknown>, { $set, $unset }: { $set?: object; $unset?: object }) => {
        const doc = find(filter)[0];
        if (!doc) return;
        Object.assign(doc, $set);
        for (const key of Object.keys($unset ?? {})) delete doc[key];
      },
    };
  };
  return { clientPromise: Promise.resolve({ db: () => ({ collection }) }) };
});

import { createHash } from "crypto";
import { createCode, redeemCode, revokeToken, userIdForToken } from "@/lib/app-tokens";
import { createInvite, findInvite, getHousehold, joinHousehold, removeMember } from "@/lib/household";

const [ann, bob, cat] = ["a", "b", "c"].map((c) => c.repeat(24));
const names = async (id: string) => (await getHousehold(id)).map((m) => m.name);

beforeEach(() => {
  vi.useRealTimers();
  store.data = {
    users: [[ann, "Ann"], [bob, "Bob"], [cat, "Cat"]].map(([id, name]) => ({ _id: new ObjectId(id), name })),
  };
});

describe("household", () => {
  it("lets someone join, see everyone, and leave again", async () => {
    expect(await joinHousehold(bob, await createInvite(ann, ann))).toBe("joined");
    expect(await names(ann)).toEqual(["Ann", "Bob"]);
    expect(await getHousehold(bob)).toMatchObject([
      { name: "Ann", isOwner: true, isYou: false },
      { name: "Bob", isOwner: false, isYou: true },
    ]);
    expect(await removeMember(bob, bob)).toBe(true);
    expect(await names(bob)).toEqual(["Bob"]);
  });

  it("only lets the owner remove others", async () => {
    await joinHousehold(bob, await createInvite(ann, ann));
    await joinHousehold(cat, await createInvite(ann, ann));
    expect(await removeMember(bob, cat)).toBe(false);
    expect(await removeMember(bob, ann)).toBe(false);
    expect(await removeMember(ann, cat)).toBe(true);
    expect(await names(ann)).toEqual(["Ann", "Bob"]);
  });

  it("refuses links that are wrong, replaced, expired, or from someone who has left", async () => {
    expect(await joinHousehold(bob, "nope")).toBe("invalid");
    const old = await createInvite(ann, ann);
    const current = await createInvite(ann, ann);
    expect(await joinHousehold(bob, old)).toBe("invalid");
    await joinHousehold(bob, current);
    const fromBob = await createInvite(bob, ann);
    expect(await findInvite(fromBob)).toMatchObject({ inviterName: "Bob" });
    await removeMember(ann, bob);
    expect(await joinHousehold(cat, fromBob)).toBe("invalid");

    const late = await createInvite(ann, ann);
    vi.useFakeTimers({ now: Date.now() + 8 * 86_400_000 });
    expect(await joinHousehold(cat, late)).toBe("invalid");
  });

  it("cancels the invite link when someone is removed or leaves", async () => {
    for (const actor of [ann, bob]) {
      const link = await createInvite(ann, ann);
      expect(await joinHousehold(bob, link)).toBe("joined");
      expect(await joinHousehold(cat, link)).toBe("joined"); // several people can use one link
      expect(await removeMember(actor, bob)).toBe(true);
      expect(await joinHousehold(bob, link)).toBe("invalid");
      expect(await names(ann)).toEqual(["Ann", "Cat"]);
      await removeMember(cat, cat);
    }
  });

  it("keeps the invite link when a removal is refused", async () => {
    const link = await createInvite(ann, ann);
    await joinHousehold(bob, link);
    expect(await removeMember(cat, bob)).toBe(false);
    expect(await joinHousehold(cat, link)).toBe("joined");
  });

  it("won't let an owner abandon the people sharing their plan", async () => {
    await joinHousehold(bob, await createInvite(ann, ann));
    expect(await joinHousehold(ann, await createInvite(cat, cat))).toBe("has-members");
  });
});

describe("app sign-in", () => {
  const verifier = "v".repeat(43);
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  it("swaps a code for a token once, and only for the app that asked", async () => {
    expect(await redeemCode(await createCode(ann, challenge), "x".repeat(43))).toBeNull();
    const code = await createCode(ann, challenge);
    const token = (await redeemCode(code, verifier))!;
    expect(await redeemCode(code, verifier)).toBeNull();
    expect(await userIdForToken(token)).toBe(ann);
    expect(JSON.stringify(store.data.appTokens)).not.toContain(token);
    await revokeToken(token);
    expect(await userIdForToken(token)).toBeNull();
  });
});
