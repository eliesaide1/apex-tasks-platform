// The sales pipeline: companies to contact, and how far each one has got.
//
// Who sees what follows the same rule as tasks, for the same reason: the admins (the CEO
// and the CTO) are answerable for delivery and see everything, while everyone else sees
// only their own work. A salesperson gets their own list; marketing sees nothing here
// unless a prospect has been put in their name.
import { Types } from "mongoose";
import { z } from "zod";
import { Lead, User, type UserDoc } from "../../Model";
import { badRequest, forbidden, notFound } from "../Common/errors";
import { parse, zRef, zText } from "../Common/validation";
import { canSeeAllTasks, isAdmin, sameId } from "../Common/permissions";
import { logActivity, notify } from "../Common/activity";
import { isId } from "../../Infrastructure/Database/database";
import { LEAD_CLOSED_STAGES, LEAD_STAGES, LEAD_STAGE_LABELS, type LeadStage } from "../Shared/constants";

type Lean = Record<string, unknown> & { _id: unknown };

const leadInput = z.object({
  company: z.string().trim().min(1, "Company name is required.").max(160),
  contactName: zText(120),
  phone: zText(60),
  email: z
    .union([z.string(), z.null()])
    .optional()
    .transform((v) => (typeof v === "string" && v.trim() !== "" ? v.trim().toLowerCase() : null))
    .refine((v) => !v || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Enter a valid email address."),
  notes: zText(2000),
  // Admins may file a prospect in somebody else's name; everyone else owns what they add.
  owner: zRef,
});

const stageInput = z.object({ stage: z.enum(LEAD_STAGES) });

/**
 * A prospect is yours if you own it. Admins see the whole board — that is what makes the
 * list useful to the CEO and CTO, who are watching the pipeline rather than working it.
 */
function visibleTo(user: UserDoc) {
  return canSeeAllTasks(user) ? {} : { owner: user.id };
}

/**
 * The same scope, but for an aggregation.
 *
 * `find()` casts a string id to an ObjectId on the way to Mongo; `aggregate()` does not,
 * so a `$match` built from `user.id` silently matches nothing and every count comes back
 * zero while the list beside it is full.
 */
function aggregateScope(user: UserDoc) {
  return canSeeAllTasks(user) ? {} : { owner: new Types.ObjectId(user.id as string) };
}

/** Load one lead, or 404 — never revealing that a lead someone else owns exists. */
async function findLead(user: UserDoc, id: string) {
  if (!isId(id)) throw notFound("Lead not found");
  const lead = await Lead.findOne({ _id: id, ...visibleTo(user) });
  if (!lead) throw notFound("Lead not found");
  return lead;
}

/** Changing a prospect: its owner, or an admin. */
function assertCanEdit(user: UserDoc, lead: { owner?: unknown }) {
  if (isAdmin(user) || sameId(lead.owner as string | null, user.id)) return;
  throw forbidden("You can only change prospects assigned to you.");
}

function serialize(l: Lean) {
  const owner = l.owner as { _id: unknown; name: string; avatarUrl?: string | null } | null;
  return {
    id: String(l._id),
    company: l.company as string,
    contactName: (l.contactName as string) ?? null,
    phone: (l.phone as string) ?? null,
    email: (l.email as string) ?? null,
    notes: (l.notes as string) ?? null,
    stage: l.stage as LeadStage,
    owner: owner?._id ? { id: String(owner._id), name: owner.name, avatarUrl: owner.avatarUrl ?? null } : null,
    lastContactedAt: (l.lastContactedAt as Date) ?? null,
    closedAt: (l.closedAt as Date) ?? null,
    createdAt: l.createdAt as Date,
    updatedAt: l.updatedAt as Date,
  };
}

/**
 * The whole board for an admin, your own for everybody else, with a count per stage so
 * the header can show the pipeline at a glance without a second request.
 */
export async function listLeads(user: UserDoc, q: Record<string, string | undefined>) {
  const scope = visibleTo(user);
  const filter: Record<string, unknown> = { ...scope };

  if (q.stage && (LEAD_STAGES as readonly string[]).includes(q.stage)) filter.stage = q.stage;
  // Admins can narrow to one salesperson; for everyone else the scope already did it.
  if (q.owner && canSeeAllTasks(user)) {
    if (!isId(q.owner)) throw badRequest("Invalid person");
    filter.owner = q.owner;
  }
  if (q.search) {
    const needle = String(q.search).trim().slice(0, 80);
    if (needle) {
      const rx = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ company: rx }, { contactName: rx }, { email: rx }];
    }
  }

  const [rows, counts] = await Promise.all([
    Lead.find(filter).sort({ updatedAt: -1 }).populate("owner", "name avatarUrl").lean(),
    Lead.aggregate<{ _id: string; n: number }>([{ $match: aggregateScope(user) }, { $group: { _id: "$stage", n: { $sum: 1 } } }]),
  ]);

  const byStage = Object.fromEntries(LEAD_STAGES.map((s) => [s, 0])) as Record<LeadStage, number>;
  for (const c of counts) if (c._id in byStage) byStage[c._id as LeadStage] = c.n;
  const total = Object.values(byStage).reduce((n, v) => n + v, 0);
  const decided = byStage.WON + byStage.LOST;

  return {
    scope: canSeeAllTasks(user) ? "all" : "mine",
    canAssign: canSeeAllTasks(user),
    byStage,
    total,
    open: total - decided,
    // Of the prospects actually decided — an unworked list shouldn't read as 0% won.
    wonRate: decided ? Math.round((byStage.WON / decided) * 100) : null,
    leads: rows.map(serialize),
  };
}

export async function createLead(user: UserDoc, input: unknown) {
  const body = parse(leadInput, input);
  // Only an admin may file a prospect against somebody else; everyone else owns theirs.
  const owner = body.owner && canSeeAllTasks(user) ? body.owner : user.id;
  if (body.owner && !canSeeAllTasks(user) && !sameId(body.owner, user.id)) {
    throw forbidden("You can only add prospects for yourself.");
  }
  if (owner && !(await User.exists({ _id: owner, active: true }))) throw badRequest("Choose a valid person.");

  const lead = await Lead.create({ ...body, owner, createdBy: user.id });
  await logActivity({
    actor: user.id,
    entity: "Lead",
    entityId: lead.id,
    action: "created",
    summary: `added ${lead.company} to the sales list`,
    link: "/leads",
  });
  // Filed against somebody else: tell them, the same way a task assignment would.
  if (!sameId(owner, user.id)) {
    await notify({ user: owner, actor: user.id, title: `New prospect for you: ${lead.company}`, link: "/leads" });
  }
  return { id: lead.id as string };
}

export async function updateLead(user: UserDoc, id: string, input: unknown) {
  const lead = await findLead(user, id);
  assertCanEdit(user, lead);
  const body = parse(leadInput, input);
  const owner = body.owner && canSeeAllTasks(user) ? body.owner : lead.owner;
  if (owner && !(await User.exists({ _id: owner, active: true }))) throw badRequest("Choose a valid person.");

  const previousOwner = lead.owner ? String(lead.owner) : null;
  lead.set({ ...body, owner });
  await lead.save();
  await logActivity({
    actor: user.id,
    entity: "Lead",
    entityId: lead.id,
    action: "updated",
    summary: `updated ${lead.company}`,
    link: "/leads",
  });
  if (owner && !sameId(owner, previousOwner) && !sameId(owner, user.id)) {
    await notify({ user: owner, actor: user.id, title: `Prospect assigned to you: ${lead.company}`, link: "/leads" });
  }
  return { ok: true };
}

/**
 * The tick. One click moves a prospect along, which is the whole interaction the sales
 * list exists for, so it is its own endpoint rather than a general update.
 *
 * Every move is written to the activity log, which is what puts it in front of the CEO
 * and CTO on their dashboard without anyone being asked to report.
 */
export async function setLeadStage(user: UserDoc, id: string, input: unknown) {
  const lead = await findLead(user, id);
  assertCanEdit(user, lead);
  const { stage } = parse(stageInput, input);
  if (lead.stage === stage) return { ok: true };

  const previous = LEAD_STAGE_LABELS[lead.stage as LeadStage] ?? lead.stage;
  lead.stage = stage;
  // Anything past "to contact" means somebody has reached out, so the stamp tracks the
  // last time this prospect was actually touched.
  if (stage !== "TO_CONTACT") lead.lastContactedAt = new Date();
  lead.closedAt = LEAD_CLOSED_STAGES.includes(stage) ? new Date() : undefined;
  await lead.save();

  await logActivity({
    actor: user.id,
    entity: "Lead",
    entityId: lead.id,
    action: "status",
    summary: `moved ${lead.company} from ${previous} to ${LEAD_STAGE_LABELS[stage]}`,
    link: "/leads",
  });
  return { ok: true, stage };
}

/** Removing a prospect: its owner, or an admin. */
export async function deleteLead(user: UserDoc, id: string) {
  const lead = await findLead(user, id);
  assertCanEdit(user, lead);
  const { company } = lead;
  await lead.deleteOne();
  await logActivity({
    actor: user.id,
    entity: "Lead",
    entityId: id,
    action: "deleted",
    summary: `removed ${company} from the sales list`,
  });
}
