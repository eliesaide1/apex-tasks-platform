// What a client sees when they sign in, and how they chase it.
//
// Deliberately its own module with its own queries rather than a filtered view of the
// staff screens. Everything here is built from scratch for an outsider, so nothing can
// reach them by being added to a shared serializer later: no estimates, no assignee
// names, no internal comments, no other client's work. What they get is their own
// requests, how far along each one is, and a way to ask about it.
import { z } from "zod";
import { Comment, Request, Task, User, type UserDoc } from "../../Model";
import { badRequest, forbidden, notFound } from "../Common/errors";
import { parse } from "../Common/validation";
import { logActivity, notify } from "../Common/activity";
import { mailClientFollowUp } from "../Common/mail";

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
function stageOf(r: { status: string; phases?: { acceptance?: { status?: string }; analysis?: { status?: string }; development?: { status?: string } } }) {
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
  // Requests still waiting for approval are not work yet and are not shown: a client
  // should not be told about something that may never be accepted.
  const requests = await Request.find({ client, "approval.status": "APPROVED" }).sort({ number: -1 }).lean();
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

  const [approvers, assignees] = await Promise.all([
    User.find({ active: true, canApproveRequests: true }).select("name email").lean(),
    Task.find({ request: request._id, assignee: { $ne: null } }).distinct("assignee"),
  ]);
  const holders = assignees.length ? await User.find({ _id: { $in: assignees }, active: true }).select("name email").lean() : [];

  const people = [...approvers, ...holders];
  const seen = new Set<string>();
  const recipients = people.filter((p) => p.email && !seen.has(String(p._id)) && seen.add(String(p._id)));

  const link = `/tasks/${request.number}`;
  for (const p of recipients) {
    await notify({ user: p._id, actor: user.id, title: `Follow-up from ${user.name} on #${request.number}`, body: request.title, link });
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
    recipients: recipients.map((p) => ({ name: p.name, email: p.email })),
  });
  return { ok: true, sentTo: recipients.length };
}
