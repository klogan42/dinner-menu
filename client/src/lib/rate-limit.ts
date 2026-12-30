import { createHash } from "crypto";
import { clientPromise } from "./mongodb";

// Counts live in MongoDB so the limit holds across serverless instances.
type Entry = { _id: string; count: number; resetAt: Date };

let indexReady: Promise<unknown> | undefined;

async function getCollection() {
  const collection = (await clientPromise).db().collection<Entry>("rateLimits");
  // Expired entries are ignored below; this index only cleans them up.
  indexReady ??= collection
    .createIndex({ resetAt: 1 }, { expireAfterSeconds: 0 })
    .catch(() => (indexReady = undefined));
  await indexReady;
  return collection;
}

/**
 * Counts an attempt and returns true if it should be blocked.
 * @param key - unique identifier (e.g. route + IP); stored hashed
 * @param limit - max attempts allowed in the window
 * @param windowMs - time window in milliseconds
 */
export async function isRateLimited(key: string, limit: number, windowMs: number): Promise<boolean> {
  const collection = await getCollection();
  const _id = createHash("sha256").update(key).digest("hex");
  const now = new Date();
  const active = { $gt: ["$resetAt", now] };

  const count = () =>
    collection.findOneAndUpdate(
      { _id },
      [
        {
          $set: {
            count: { $cond: [active, { $add: ["$count", 1] }, 1] },
            resetAt: { $cond: [active, "$resetAt", new Date(now.getTime() + windowMs)] },
          },
        },
      ],
      { upsert: true, returnDocument: "after" }
    );

  let entry;
  try {
    entry = await count();
  } catch (err) {
    // Two first attempts can race to insert the same key; the loser retries.
    if ((err as { code?: number }).code !== 11000) throw err;
    entry = await count();
  }
  return (entry?.count ?? 0) > limit;
}

export function clientIp(headers: Headers) {
  return headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}
