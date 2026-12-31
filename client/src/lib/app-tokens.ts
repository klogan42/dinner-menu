import { createHash, randomBytes } from "crypto";
import { clientPromise } from "@/lib/mongodb";

// Sign-in for the iOS app. The app opens /app/connect in a browser sheet, where the user signs in as
// usual and gets a one-time code; the app swaps the code for a long-lived token. The app proves the
// code is its own with PKCE: it sends a hash first and the original value with the code.

const CODE_LASTS_MS = 5 * 60 * 1000;
const TOKEN_LASTS_MS = 365 * 24 * 60 * 60 * 1000;
/** For accounts with no email or password: the token is their only way in, so it must never lapse. */
export const NEVER_EXPIRES = new Date("9999-12-31T00:00:00Z");

type Stored = { _id: string; userId: string; expiresAt: Date; challenge?: string };

const newSecret = () => randomBytes(32).toString("base64url");
const hash = (secret: string) => createHash("sha256").update(secret).digest("base64url");

let indexesReady: Promise<unknown> | undefined;

async function collections() {
  const db = (await clientPromise).db();
  const codes = db.collection<Stored>("appCodes");
  const tokens = db.collection<Stored>("appTokens");
  // Expiry is checked on every read; these indexes only clean up
  indexesReady ??= Promise.all(
    [codes, tokens].map((c) => c.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }))
  ).catch(() => (indexesReady = undefined));
  await indexesReady;
  return { codes, tokens };
}

export async function createCode(userId: string, challenge: string) {
  const { codes } = await collections();
  const code = newSecret();
  await codes.insertOne({ _id: hash(code), userId, challenge, expiresAt: new Date(Date.now() + CODE_LASTS_MS) });
  return code;
}

/** Returns a token, or null when the code is wrong, used, expired, or not this app's. */
export async function redeemCode(code: string, verifier: string) {
  const { codes } = await collections();
  const stored = await codes.findOneAndDelete({ _id: hash(code) });
  if (!stored || stored.expiresAt < new Date() || stored.challenge !== hash(verifier)) return null;
  return createToken(stored.userId);
}

export async function createToken(userId: string, expiresAt = new Date(Date.now() + TOKEN_LASTS_MS)) {
  const { tokens } = await collections();
  const token = newSecret();
  await tokens.insertOne({ _id: hash(token), userId, expiresAt });
  return token;
}

export async function userIdForToken(token: string) {
  const { tokens } = await collections();
  const stored = await tokens.findOne({ _id: hash(token), expiresAt: { $gt: new Date() } });
  return stored?.userId ?? null;
}

export async function revokeToken(token: string) {
  const { tokens } = await collections();
  await tokens.deleteOne({ _id: hash(token) });
}
