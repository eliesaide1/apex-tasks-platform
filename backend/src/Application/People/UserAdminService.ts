// Account administration (admins only — enforced by the controller).
import { z } from "zod";
import { Availability, Client, Department, Lead, Meeting, Notification, Post, Request, Task, User, type UserDoc } from "../../Model";
import { isId } from "../../Infrastructure/Database/database";
import { generateTemporaryPassword, hashPassword } from "../../Infrastructure/Security/password";
import { HttpError, notFound } from "../Common/errors";
import { parse, zRef } from "../Common/validation";
import { logActivity } from "../Common/activity";
import { ROLES } from "../Shared/constants";
import { validZone, wouldCreateCycle } from "./helpers";

const accountSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter a valid email")),
  title: z.string().trim().min(1, "Job title is required").max(120),
  role: z.enum(ROLES),
  department: zRef,
  manager: zRef,
  timezone: z.string().trim().min(1).refine(validZone, "Unknown time zone."),
  // Defaulted rather than required: a client's form does not carry one, because a client
  // holds no tasks for a week to have capacity in.
  weeklyCapacityHours: z.coerce.number().min(0).max(80).default(0),
  // Only meaningful on a CLIENT account, where it is the whole of their access.
  client: zRef,
}).refine((v) => v.role !== "CLIENT" || !!v.client, {
  message: "Choose which client this person signs in for.",
  path: ["client"],
});

/**
 * The fields that only mean something for one kind of account.
 *
 * A client has no team, nobody to report to and no weekly capacity — they do not appear in
 * the org chart and hold no tasks — so those are cleared here rather than trusted from the
 * form. Staff lose the client link for the mirror of the same reason: a demoted-then-
 * promoted account must not carry an outsider's access back in with it.
 */
function roleFields(data: { role: string; client?: string | null; department?: string | null; manager?: string | null }, weeklyCapacityHours: number) {
  return data.role === "CLIENT"
    ? { client: data.client ?? null, department: null, manager: null, weeklyCapacityMins: 0 }
    : { client: null, weeklyCapacityMins: Math.round(weeklyCapacityHours * 60) };
}

/** Remaining active admins other than `userId`. */
const otherActiveAdmins = (userId: string) => User.countDocuments({ role: "ADMIN", active: true, _id: { $ne: userId } });

async function checkRefs(data: { department: string | null; client?: string | null }) {
  if (data.department && !(await Department.exists({ _id: data.department }))) throw new HttpError(400, "Unknown team.");
  if (data.client && !(await Client.exists({ _id: data.client }))) throw new HttpError(400, "Unknown client.");
}

/**
 * Somebody counts as here if the portal heard from them in the last five minutes.
 *
 * Wider than the two minutes between writes, so an open session never blinks out between
 * them. Decided on the server's clock: a browser with the wrong time would otherwise show
 * the whole company as offline, or all of it as here.
 */
const ONLINE_WITHIN = 5 * 60 * 1000;

export async function listUsers() {
  const users = await User.find()
    .sort({ active: -1, name: 1 })
    .select("name email title role avatarUrl active mustChangePassword lastLoginAt lastSeenAt department")
    .populate("department", "name")
    .lean();
  const now = Date.now();
  return users.map((u) => ({
    ...u,
    id: String(u._id),
    online: !!u.active && !!u.lastSeenAt && now - new Date(u.lastSeenAt).getTime() < ONLINE_WITHIN,
  }));
}

export async function getUser(id: string) {
  if (!isId(id)) throw notFound("User not found.");
  const user = await User.findById(id);
  if (!user) throw notFound("User not found.");
  return user;
}

/** Creates the account; the temporary password is only ever returned here, once. */
export async function createUser(actor: UserDoc, input: unknown) {
  const { weeklyCapacityHours, ...data } = parse(accountSchema, input);
  await checkRefs(data);
  if (await User.exists({ email: data.email })) throw new HttpError(409, "An account with that email already exists.");

  const password = generateTemporaryPassword();
  const user = await User.create({
    ...data,
    ...roleFields(data, weeklyCapacityHours),
    passwordHash: await hashPassword(password),
    mustChangePassword: true,
  });
  await logActivity({
    actor: actor.id,
    entity: "User",
    entityId: user.id,
    action: "created",
    summary: `created an account for ${user.name} (${user.title})`,
    link: `/people/${user.id}`,
  });
  return { user, tempPassword: password };
}

export async function updateUser(actor: UserDoc, id: string, input: unknown) {
  if (!isId(id)) throw notFound("User not found.");
  const { weeklyCapacityHours, ...data } = parse(accountSchema, input);
  await checkRefs(data);

  const user = await User.findById(id);
  if (!user) throw notFound("User not found.");
  if (await User.exists({ email: data.email, _id: { $ne: id } })) throw new HttpError(409, "Another account already uses that email.");
  if (user.role === "ADMIN" && data.role !== "ADMIN" && user.active && (await otherActiveAdmins(id)) === 0) {
    throw new HttpError(400, "This is the last active admin. Make someone else an admin first.");
  }
  if (await wouldCreateCycle(id, data.manager)) {
    throw new HttpError(400, "That manager reports to this person (directly or indirectly). Pick someone else.");
  }

  const roleChanged = user.role !== data.role;
  Object.assign(user, data, roleFields(data, weeklyCapacityHours));
  await user.save();
  await logActivity({
    actor: actor.id,
    entity: "User",
    entityId: id,
    action: "updated",
    summary: roleChanged ? `changed ${user.name}'s role to ${user.role}` : `updated ${user.name}'s account`,
    link: `/people/${id}`,
  });
  return user;
}

export async function resetPassword(actor: UserDoc, id: string) {
  if (!isId(id)) throw notFound("User not found.");
  const password = generateTemporaryPassword();
  const user = await User.findByIdAndUpdate(id, { passwordHash: await hashPassword(password), mustChangePassword: true }, { new: true });
  if (!user) throw notFound("User not found.");
  await logActivity({
    actor: actor.id,
    entity: "User",
    entityId: user.id,
    action: "updated",
    summary: `reset ${user.name}'s password`,
    link: `/people/${user.id}`,
  });
  return { email: user.email, tempPassword: password };
}

export async function setActive(actor: UserDoc, id: string, input: unknown) {
  if (!isId(id)) throw notFound("User not found.");
  const { active } = parse(z.object({ active: z.boolean() }), input);
  if (!active && id === actor.id) throw new HttpError(400, "You cannot deactivate your own account.");
  const user = await User.findById(id);
  if (!user) throw notFound("User not found.");
  if (!active && user.role === "ADMIN" && (await otherActiveAdmins(id)) === 0) {
    throw new HttpError(400, "This is the last active admin and cannot be deactivated.");
  }
  user.active = active;
  await user.save();
  await logActivity({
    actor: actor.id,
    entity: "User",
    entityId: id,
    action: active ? "reactivated" : "deactivated",
    summary: `${active ? "reactivated" : "deactivated"} ${user.name}'s account`,
    link: `/people/${id}`,
  });
  return { user, message: active ? `${user.name} can sign in again.` : `${user.name} can no longer sign in.` };
}

/**
 * Remove somebody from the portal entirely.
 *
 * Deactivating is the usual answer and stays the recommended one — it ends their access
 * while leaving every line of history intact. Deleting is for the accounts that should
 * never have existed: a duplicate, a test, somebody added by mistake.
 *
 * It refuses while they still hold work. A request with no owner and tasks assigned to
 * an id that no longer resolves is worse than an account sitting deactivated, and the
 * refusal says what to reassign rather than making the admin guess.
 *
 * What goes with them is only ever theirs: their availability, their notifications,
 * their seat at meetings, and the reporting line of anybody who reported to them, which
 * would otherwise point at nothing and break the org chart. What they wrote stays —
 * comments and the activity log are the record of what happened, and the screens already
 * read a missing author as a former member.
 */
export async function deleteUser(actor: UserDoc, id: string) {
  if (!isId(id)) throw notFound("User not found.");
  if (id === actor.id) throw new HttpError(400, "You cannot delete your own account.");
  const user = await User.findById(id);
  if (!user) throw notFound("User not found.");
  if (user.role === "ADMIN" && (await otherActiveAdmins(id)) === 0) {
    throw new HttpError(400, "This is the last admin. Make somebody else an admin first.");
  }

  const [tasks, requests, teams, meetings, leads, posts] = await Promise.all([
    Task.countDocuments({ assignees: user._id, status: { $nin: ["DONE"] } }),
    Request.countDocuments({ owner: user._id, status: { $nin: ["DONE", "CANCELLED"] } }),
    Department.countDocuments({ lead: user._id }),
    Meeting.countDocuments({ organizer: user._id }),
    Lead.countDocuments({ owner: user._id }),
    Post.countDocuments({ owner: user._id }),
  ]);
  const holding = [
    tasks && `${tasks} open task${tasks === 1 ? "" : "s"}`,
    requests && `${requests} open request${requests === 1 ? "" : "s"}`,
    teams && `${teams} team${teams === 1 ? "" : "s"} they lead`,
    meetings && `${meetings} meeting${meetings === 1 ? "" : "s"} they called`,
    leads && `${leads} prospect${leads === 1 ? "" : "s"}`,
    posts && `${posts} content item${posts === 1 ? "" : "s"}`,
  ].filter(Boolean) as string[];
  if (holding.length) {
    throw new HttpError(
      400,
      `${user.name} still has ${holding.join(", ")}. Hand that over to somebody else first, or deactivate the account instead — that ends their access and keeps the history.`,
    );
  }

  const { name, email } = user;
  await Promise.all([
    Availability.deleteMany({ user: user._id }),
    Notification.deleteMany({ user: user._id }),
    Meeting.updateMany({ "attendees.user": user._id }, { $pull: { attendees: { user: user._id } } }),
    // Anybody who reported to them is left reporting to nobody rather than to a ghost.
    User.updateMany({ manager: user._id }, { manager: null }),
  ]);
  await user.deleteOne();

  await logActivity({
    actor: actor.id,
    entity: "User",
    entityId: id,
    action: "deleted",
    summary: `deleted the account for ${name} (${email})`,
  });
  return { name };
}
