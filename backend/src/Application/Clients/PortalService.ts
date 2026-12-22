// What a client sees when they sign in, and how they chase it.
//
// Deliberately its own module with its own queries rather than a filtered view of the
// staff screens. Everything here is built from scratch for an outsider, so nothing can
// reach them by being added to a shared serializer later: no estimates, no assignee
// names, no internal comments, no other client's work. What they get is their own
// requests, how far along each one is, and a way to ask about it.
import { z } from "zod";
import { Client, Comment, Project, Request, Task, User, nextRequestNumber, type UserDoc } from "../../Model";
import { badRequest, forbidden, notFound } from "../Common/errors";
import { parse } from "../Common/validation";
import { logActivity, notify } from "../Common/activity";
import { mailClientFollowUp, mailRequestRaised } from "../Common/mail";
import { approversFor } from "../Tasks/ApprovalService";
import { getSettings } from "../Core/SettingsService";
import { getProjectTeam } from "../Tasks/ProjectTeam";

/** The client this account belongs to, or a refusal that says what is wrong. */
function clientOf(user: UserDoc) {
  const id = user.client ? String(user.client) : null;
  if (!id) throw forbidden("This account is not linked to a client yet.");
  return id;
}

/**
 * How far along a request is, in the words the phases already use. A client asking "where
 * is it?" wants this sentence, not a task list — and a task list is exactly the thing
 * that would leak who is doing what and how long we said it would take.
 */
function stageOf(r: { status: string; approval?: { status?: string }; phases?: { acceptance?: { status?: string }; analysis?: { status?: string }; development?: { status?: string } } }) {
  // Their own request, not yet accepted. Said plainly rather than shown as "Received",
  // which would imply the work had started when it has not been agreed to yet.
  if (r.approval?.status === "PENDING") return "Awaiting review";
  if (r.approval?.status === "REJECTED") return "Declined";
  if (r.status === "CANCELLED") return "Cancelled";
  if (r.status === "DONE") return "Delivered";
  const p = r.phases ?? {};
  if (p.development?.status === "REVIEW") return "In review";
  if (p.development?.status === "FINALIZED") return "Delivered";
  if (p.analysis?.status === "FINALIZED") return "In progress";
  if (p.acceptance?.status === "ACCEPTED") return "Planning";
  if (p.acceptance?.status === "CANCELLED") return "Cancelled";
  return "Received";
}

export async function listMyRequests(user: UserDoc) {
  const client = clientOf(user);
  // Approved work, plus anything this person raised themselves. A request raised
  // internally and not yet accepted stays hidden — telling a client about something that
  // may never be agreed to is worse than silence — but hiding somebody's own submission
  // from them would make the portal look like it had swallowed it.
  const requests = await Request.find({
    client,
    $or: [{ "approval.status": "APPROVED" }, { createdBy: user._id }],
  })
    .sort({ number: -1 })
    .lean();
  const ids = requests.map((r) => r._id);
  const [counts, followUps] = await Promise.all([
    Task.aggregate<{ _id: unknown; total: number; done: number }>([
      { $match: { request: { $in: ids } } },
      { $group: { _id: "$request", total: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ["$status", "DONE"] }, 1, 0] } } } },
    ]),
    // Only what this client has sent. Internal discussion stays internal.
    Comment.find({ request: { $in: ids }, author: user._id }).sort({ createdAt: 1 }).select("request body createdAt").lean(),
  ]);
  const byRequest = new Map(counts.map((c) => [String(c._id), c]));
  const mine = new Map<string, { body: string; createdAt: Date }[]>();
  for (const c of followUps) {
    const k = String(c.request);
    mine.set(k, [...(mine.get(k) ?? []), { body: String(c.body), createdAt: c.createdAt as Date }]);
  }

  return {
    requests: requests.map((r) => {
      const c = byRequest.get(String(r._id));
      return {
        number: r.number,
        title: r.title,
        description: r.description ?? null,
        stage: stageOf(r as never),
        approval: r.approval?.status ?? "APPROVED",
        status: r.status,
        priority: r.priority,
        dueDate: r.dueDate ?? null,
        createdAt: r.createdAt,
        closedAt: r.closedAt ?? null,
        // Progress as a fraction of the work, which is true without saying what the work is.
        tasksDone: c?.done ?? 0,
        tasksTotal: c?.total ?? 0,
        followUps: mine.get(String(r._id)) ?? [],
      };
    }),
  };
}

/** What the client is shown before sending: who it comes from, and where it lands. */
export async function followUpRecipients(user: UserDoc, numberParam: string) {
  const client = clientOf(user);
  const number = Number(numberParam);
  if (!Number.isInteger(number)) throw notFound("Request not found.");
  const request = await Request.findOne({ number }).select("number client approval").lean();
  if (!request || String(request.client ?? "") !== client) throw notFound("Request not found.");

  const { to, cc, bcc } = await recipientsFor(request._id);
  const strip = (list: Addressee[]) => list.map(({ name, email }) => ({ name, email }));
  return { from: { name: user.name, email: user.email }, to: strip(to), cc: strip(cc), bcc: strip(bcc) };
}

const newRequestSchema = z.object({
  title: z.string().trim().min(1, "Give the request a title.").max(200),
  description: z.string().trim().max(5000).optional().default(""),
  // No "Urgent": urgency against everything else Apex is carrying is not a judgement a
  // client can make from outside, and the approver sets the real priority when accepting.
  priority: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
});

/**
 * A request raised by the client themselves. It always waits for approval — it is the one
 * kind of request nobody inside Apex has agreed to yet — so the approvers are told the
 * same way they are told about any other pending request.
 *
 * It needs a project, which the client has no way to choose: which team does the work is
 * an internal question. It lands in the client's configured project, or the first one
 * there is, and the approver re-files it while deciding.
 */
export async function createRequest(user: UserDoc, input: unknown) {
  const clientId = clientOf(user);
  const body = parse(newRequestSchema, input);

  const client = await Client.findById(clientId).select("name defaultProject").lean();
  const project =
    (client?.defaultProject && (await Project.exists({ _id: client.defaultProject, archived: false })) ? String(client.defaultProject) : null) ??
    String((await Project.findOne({ archived: false }).sort({ order: 1, code: 1 }).select("_id").lean())?._id ?? "");
  if (!project) throw badRequest("Apex has no project set up to receive this yet.");

  const team = await getProjectTeam(project);
  const number = await nextRequestNumber();
  const request = await Request.create({
    number,
    project,
    client: clientId,
    title: body.title,
    description: body.description || null,
    type: "SUPPORT",
    priority: body.priority,
    owner: team.lead?.id ?? null,
    createdBy: user._id,
    approval: { status: "PENDING", auto: false, bypassed: false },
  });

  const link = `/tasks/${number}`;
  const approvers = await approversFor(user.id);
  for (const a of approvers) {
    await notify({ user: a._id, actor: user.id, title: `Approve request #${number}?`, body: `${client?.name ?? "A client"} raised it`, link });
  }
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: number,
    action: "created",
    summary: `raised request #${number} "${request.title}" from the client portal — waiting for approval`,
    link,
  });
  await mailRequestRaised({ request, author: user, approvers, taskCount: 0 });
  return { number };
}

type Addressee = { id: string; name: string; email: string };

/**
 * Who a follow-up on this request goes to, and on which line.
 *
 * Addressed to the people actually holding the work, because they are being asked a
 * question; the approvers are copied, because they are answerable for the request without
 * being the ones to answer. Nothing is blind-copied — a client is shown this list before
 * they send, and a hidden recipient under a list presented as complete would make that
 * screen a lie.
 *
 * This is the only definition of it. The preview the client sees and the message that
 * goes out both come from here, so the two cannot drift.
 */
export async function recipientsFor(requestId: unknown): Promise<{ to: Addressee[]; cc: Addressee[]; bcc: Addressee[] }> {
  const [approvers, assigneeIds, settings] = await Promise.all([
    User.find({ active: true, canApproveRequests: true }).select("name email").lean(),
    Task.find({ request: requestId, assignee: { $ne: null } }).distinct("assignee"),
    // Standing instructions from Admin → Settings: addresses that should be on every one
    // of these, which cannot be found from the request because they belong to nobody.
    getSettings(),
  ]);
  const holders = assigneeIds.length ? await User.find({ _id: { $in: assigneeIds }, active: true }).select("name email").lean() : [];
  const person = (u: { _id: unknown; name: string; email: string }) => ({ id: String(u._id), name: u.name, email: u.email });

  // Where an admin has named somebody wins, and the automatic placement fills in around
  // it. Doing it the other way round meant putting the CEO on To in Settings changed
  // nothing: he was already on Cc as an approver by the time that list was read, so the
  // instruction was silently dropped — the one outcome a settings screen must never have.
  const named = new Set<string>();
  const line = (list: string[]): Addressee[] =>
    list
      .map((email) => email.toLowerCase())
      .filter((email) => !named.has(email) && named.add(email))
      .map((email) => ({ id: `set:${email}`, name: "", email }));

  const to = line(settings.clientFollowUpTo);
  const cc = line(settings.clientFollowUpCc);
  const bcc = line(settings.clientFollowUpBcc);

  // Whoever is holding the work is addressed, and the approvers are copied — unless an
  // admin has already placed them somewhere, in which case that is where they stay.
  const add = (dest: Addressee[], people: { _id: unknown; name: string; email: string }[]) => {
    for (const u of people) {
      const email = (u.email ?? "").toLowerCase();
      if (!email || named.has(email)) continue;
      named.add(email);
      dest.push({ ...person(u), email: u.email });
    }
  };
  add(to, holders);
  add(cc, approvers);

  // An address configured by hand gets its name back if it turns out to be somebody's
  // account, so the client sees "Gabriel Sabbagh <…>" rather than a bare address.
  const byEmail = new Map([...holders, ...approvers].map((u) => [u.email?.toLowerCase(), u]));
  for (const entry of [...to, ...cc, ...bcc]) {
    const match = byEmail.get(entry.email.toLowerCase());
    if (match && !entry.name) {
      entry.id = String(match._id);
      entry.name = match.name;
    }
  }
  return { to, cc, bcc };
}

const followUpSchema = z.object({
  message: z.string().trim().min(1, "Write your message first.").max(5000),
});

/**
 * A follow-up from the client: kept on the request as a comment, so the people working on
 * it see it where they already look, and emailed, so they see it without looking.
 *
 * It goes to the approvers — the CEO and the CTO — and to whoever is actually holding the
 * work. Named by flag and by assignment rather than by name, so it keeps reaching the
 * right people when the work moves or the roles change.
 */
export async function sendFollowUp(user: UserDoc, numberParam: string, input: unknown) {
  const client = clientOf(user);
  const { message } = parse(followUpSchema, input);
  const number = Number(numberParam);
  if (!Number.isInteger(number)) throw notFound("Request not found.");

  const request = await Request.findOne({ number }).select("number title client approval").lean();
  // Same 404 for "no such request" and "not yours": a client must not be able to learn
  // which numbers exist by asking for them one at a time.
  if (!request || String(request.client ?? "") !== client) throw notFound("Request not found.");
  if (request.approval?.status !== "APPROVED") throw badRequest("This request is not open yet.");

  await Comment.create({ request: request._id, author: user._id, body: message });

  const { to, cc, bcc } = await recipientsFor(request._id);
  const recipients = [...to, ...cc, ...bcc];

  const link = `/tasks/${request.number}`;
  // Only the ones that are accounts: a standing copy is a mailbox, with nobody behind it
  // to open a notification.
  for (const p of recipients.filter((x) => !x.id.startsWith("set:"))) {
    await notify({ user: p.id, actor: user.id, title: `Follow-up from ${user.name} on #${request.number}`, body: request.title, link });
  }
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: request.number,
    action: "comment",
    summary: `followed up on #${request.number} as the client`,
    link,
  });
  await mailClientFollowUp({
    request: { number: request.number, title: request.title },
    from: { name: user.name, email: user.email },
    message,
    to,
    cc,
    bcc,
  });
  return { ok: true, sentTo: recipients.length };
}
