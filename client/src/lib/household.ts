import { createHash, randomBytes } from "crypto";
import { ObjectId } from "mongodb";
import { clientPromise } from "@/lib/mongodb";
import { isValidId } from "@/lib/session";

// People share a plan by pointing at the same `planId`: the id of the account that started it.
// Joining leaves your own recipes and meals untouched under your own id, so leaving brings them back.

const INVITE_LASTS_MS = 7 * 24 * 60 * 60 * 1000;

type User = { _id: ObjectId; name?: string; email?: string; planId?: string };
type Invite = { _id: string; planId: string; invitedBy: string; expiresAt: Date };

export interface HouseholdMember {
  id: string;
  name: string;
  isYou: boolean;
  isOwner: boolean;
}

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const planOf = (user: User) => user.planId ?? user._id.toString();

async function collections() {
  const db = (await clientPromise).db();
  return { users: db.collection<User>("users"), invites: db.collection<Invite>("householdInvites") };
}

const byId = (id: string) => ({ _id: new ObjectId(id) });

/** Everyone on a plan: its owner, unless they've deleted their account, and those who joined. */
export async function planMembers(planId: string) {
  const { users } = await collections();
  const joined = await users.find({ planId }).toArray();
  const owner = await users.findOne(byId(planId));
  return owner && planOf(owner) === planId ? [owner, ...joined.filter((u) => !u._id.equals(owner._id))] : joined;
}

export async function getHousehold(userId: string): Promise<HouseholdMember[]> {
  const { users } = await collections();
  const you = await users.findOne(byId(userId));
  if (!you) return [];
  const planId = planOf(you);
  return (await planMembers(planId)).map((user) => ({
    id: user._id.toString(),
    name: user.name || user.email?.split("@")[0] || "Someone",
    isYou: user._id.equals(you._id),
    isOwner: user._id.toString() === planId,
  }));
}

/** Makes a link token. Any earlier link for the plan stops working. */
export async function createInvite(userId: string, planId: string) {
  const { invites } = await collections();
  const token = randomBytes(24).toString("base64url");
  await invites.deleteMany({ planId });
  await invites.insertOne({
    _id: hash(token), planId, invitedBy: userId, expiresAt: new Date(Date.now() + INVITE_LASTS_MS),
  });
  return token;
}

export async function findInvite(token: string) {
  const { users, invites } = await collections();
  const invite = await invites.findOne({ _id: hash(token), expiresAt: { $gt: new Date() } });
  if (!invite) return null;
  const inviter = await users.findOne(byId(invite.invitedBy));
  // The link dies with the inviter's own place on the plan
  if (!inviter || planOf(inviter) !== invite.planId) return null;
  return { planId: invite.planId, inviterName: inviter.name || "Someone" };
}

export type JoinResult = "joined" | "invalid" | "already-member" | "has-members";

export async function joinHousehold(userId: string, token: string): Promise<JoinResult> {
  const { users } = await collections();
  const invite = await findInvite(token);
  if (!invite) return "invalid";
  const user = await users.findOne(byId(userId));
  if (!user) return "invalid";
  if (planOf(user) === invite.planId) return "already-member";
  // Others would be left on a plan whose owner has gone elsewhere
  if ((await users.countDocuments({ planId: userId, _id: { $ne: user._id } })) > 0) return "has-members";
  if (invite.planId === userId) await users.updateOne(byId(userId), { $unset: { planId: "" } });
  else await users.updateOne(byId(userId), { $set: { planId: invite.planId } });
  return "joined";
}

/**
 * Removes someone who joined a plan. They can remove themselves; the owner can remove anyone.
 * The plan's invite link stops working too, or they could use it to come straight back.
 */
export async function removeMember(actorId: string, memberId: string): Promise<boolean> {
  if (!isValidId(memberId)) return false;
  const { users, invites } = await collections();
  const member = await users.findOne(byId(memberId));
  if (!member?.planId || member.planId === memberId) return false;
  if (actorId !== memberId && actorId !== member.planId) return false;
  await invites.deleteMany({ planId: member.planId });
  await users.updateOne(byId(memberId), { $unset: { planId: "" } });
  return true;
}
