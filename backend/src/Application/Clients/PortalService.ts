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
import { isClient } from "../Common/permissions";
import { parse } from "../Common/validation";
import { hasText, htmlToText, sanitizeMessageHtml } from "../Shared/html";
import { logActivity, notify } from "../Common/activity";
import { mailApexReply, mailClientFollowUp, mailRequestRaised } from "../Common/mail";
import { approversFor } from "../Tasks/ApprovalService";
import { findRequest as findRequestOr404 } from "../Tasks/TaskMappers";
import { requestAccess } from "../Tasks/RequestService";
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
  const [counts, summaries] = await Promise.all([
    Task.aggregate<{ _id: unknown; total: number; done: number }>([
      { $match: { request: { $in: ids } } },
      { $group: { _id: "$request", total: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ["$status", "DONE"] }, 1, 0] } } } },
    ]),
    /**
     * A count and the latest message, not the thread.
     *
     * The list used to carry every message of every request, which is fine at three and
     * absurd at two hundred: a screen that only shows the newest line was downloading
     * every word ever written in order to show it. The thread is fetched when a request
     * is actually opened.
     *
     * Internal notes are excluded by kind rather than by author: a reply written for the
     * client is theirs to read, and a colleague thinking out loud on the request is not.
     */
    Comment.aggregate<{ _id: unknown; messages: number; files: number; last: { body: string; kind: string; createdAt: Date; author: unknown } }>([
      { $match: { request: { $in: ids }, kind: { $in: ["CLIENT_EMAIL", "CLIENT_REPLY", "CLIENT_REMINDER", "APEX_REPLY"] } } },
      { $sort: { createdAt: 1 } },
      {
        $group: {
          _id: "$request",
          messages: { $sum: 1 },
          files: { $sum: { $size: { $ifNull: ["$attachments", []] } } },
          last: { $last: { body: "$body", kind: "$kind", createdAt: "$createdAt", author: "$author" } },
        },
      },
    ]),
  ]);
  const byRequest = new Map(counts.map((c) => [String(c._id), c]));
  const threads = new Map(summaries.map((t) => [String(t._id), t]));
  const authors = await User.find({ _id: { $in: summaries.map((t) => t.last?.author).filter(Boolean) } })
    .select("name")
    .lean();
  const nameOf = new Map(authors.map((a) => [String(a._id), a.name]));

  return {
    requests: requests.map((r) => {
      const c = byRequest.get(String(r._id));
      const t = threads.get(String(r._id));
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
        messageCount: t?.messages ?? 0,
        fileCount: t?.files ?? 0,
        lastMessage: t?.last
          ? {
              kind: String(t.last.kind),
              author: nameOf.get(String(t.last.author)) ?? "Apex",
              createdAt: t.last.createdAt,
            }
          : null,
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
  // Rich text from the editor: sanitised below rather than trusted, and checked for
  // actual words rather than length, since "<p><br></p>" is an empty message wearing
  // twelve characters.
  message: z.string().max(20_000),
  /** Ticked when the client is chasing rather than adding something new. */
  reminder: z.coerce.boolean().default(false),
});

/**
 * A message as a letter: the greeting and the sign-off are the portal's, the middle is
 * theirs.
 *
 * Added here rather than typed by the writer so every message that leaves looks like it
 * came from the same company, and so the stored copy and the email are the same thing —
 * a trail where the record reads differently from what was received is not a trail.
 */
function asLetter(bodyHtml: string, signOffName: string) {
  return `<p>Dear Sirs,</p>${bodyHtml}<p>Best Regards,<br>${signOffName}</p>`;
}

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
  const { message, reminder } = parse(followUpSchema, input);
  const written = sanitizeMessageHtml(message);
  if (!hasText(written)) throw badRequest("Write your message first.");
  const body = asLetter(written, user.name);
  const number = Number(numberParam);
  if (!Number.isInteger(number)) throw notFound("Request not found.");

  const request = await Request.findOne({ number }).select("number title client approval").lean();
  // Same 404 for "no such request" and "not yours": a client must not be able to learn
  // which numbers exist by asking for them one at a time.
  if (!request || String(request.client ?? "") !== client) throw notFound("Request not found.");
  if (request.approval?.status !== "APPROVED") throw badRequest("This request is not open yet.");

  const { to, cc, bcc } = await recipientsFor(request._id);

  // The first message from this client on this request is the request's own email; after
  // that they are replies, unless they say they are chasing. Worked out rather than
  // asked, because nobody picks "is this my first message" correctly from a dropdown.
  const earlier = await Comment.countDocuments({ request: request._id, kind: { $in: ["CLIENT_EMAIL", "CLIENT_REPLY", "CLIENT_REMINDER"] } });
  const kind = reminder ? "CLIENT_REMINDER" : earlier === 0 ? "CLIENT_EMAIL" : "CLIENT_REPLY";
  const line = (list: Addressee[], name: "TO" | "CC" | "BCC") => list.map((p) => ({ name: p.name, email: p.email, line: name }));
  const comment = await Comment.create({
    request: request._id,
    author: user._id,
    body,
    kind,
    sentTo: [...line(to, "TO"), ...line(cc, "CC"), ...line(bcc, "BCC")],
  });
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
    message: body,
    to,
    cc,
    bcc,
  });
  return { ok: true, sentTo: recipients.length, messageId: String(comment._id) };
}

// ── The other direction ──

const replySchema = z.object({
  message: z.string().max(20_000),
});

/**
 * A reply to the client, sent from the request by whoever is working on it.
 *
 * It lives on the request rather than in the sender's Sent folder, which is the whole
 * point: "has the client been answered?" was a question only the person who answered
 * could settle, and only from memory. Anyone who can open the request — which includes
 * everybody holding a task on it — can see that it was answered, when, and by whom.
 */
export async function replyToClient(user: UserDoc, numberParam: string, input: unknown) {
  const { message } = parse(replySchema, input);
  const written = sanitizeMessageHtml(message);
  if (!hasText(written)) throw badRequest("Write the reply first.");
  const body = asLetter(written, user.name);
  const found = await findRequestOr404(numberParam);
  await requestAccess(user, found);

  const request = await Request.findById(found._id).select("number title client").lean();
  if (!request?.client) throw badRequest("This request has no client to reply to.");

  // The client's own people: the accounts that sign in for them. Addressed by their link
  // to the client rather than by an address typed somewhere, so it follows the account.
  const contacts = await User.find({ active: true, role: "CLIENT", client: request.client }).select("name email").lean();
  if (!contacts.length) throw badRequest("This client has nobody to receive it — give them a portal account first.");

  const settings = await getSettings();
  const cc = settings.clientFollowUpCc.map((email) => ({ name: "", email }));
  const bcc = settings.clientFollowUpBcc.map((email) => ({ name: "", email }));
  const to = contacts.filter((c) => c.email).map((c) => ({ name: c.name, email: c.email }));

  const line = (list: { name: string; email: string }[], name: "TO" | "CC" | "BCC") => list.map((p) => ({ ...p, line: name }));
  const reply = await Comment.create({
    request: found._id,
    author: user._id,
    body,
    kind: "APEX_REPLY",
    sentTo: [...line(to, "TO"), ...line(cc, "CC"), ...line(bcc, "BCC")],
  });

  const link = `/tasks/${request.number}`;
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: request.number,
    action: "comment",
    summary: `replied to the client on #${request.number}`,
    link,
  });
  for (const c of contacts) {
    await notify({ user: c._id, actor: user.id, title: `Apex replied on #${request.number}`, body: request.title, link });
  }
  await mailApexReply({
    request: { number: request.number, title: request.title },
    from: { name: user.name, email: user.email },
    message: body,
    to,
    cc,
    bcc,
  });
  // The id comes back so the browser can attach the files to the message it just sent:
  // the message has to exist before anything can hang off it.
  return { ok: true, sentTo: to.length + cc.length + bcc.length, messageId: String(reply._id) };
}

// ── Reading a thread that may be long ──

const CORRESPONDENCE = ["CLIENT_EMAIL", "CLIENT_REPLY", "CLIENT_REMINDER", "APEX_REPLY"];

/**
 * The request behind a number, and whether this person may read its correspondence.
 *
 * One check for both sides: staff get the ordinary request access, a client gets their
 * own client's requests and the same 404 as a stranger for anything else.
 */
async function readable(user: UserDoc, numberParam: string) {
  const number = Number(numberParam);
  if (!Number.isInteger(number)) throw notFound("Request not found.");
  const request = await Request.findOne({ number }).select("number title client").lean();
  if (!request) throw notFound("Request not found.");
  if (isClient(user)) {
    if (!user.client || String(request.client ?? "") !== String(user.client)) throw notFound("Request not found.");
    return request;
  }
  await requestAccess(user, request);
  return request;
}

/**
 * A page of the correspondence, newest first.
 *
 * Newest first because that is the end people read: the question a thread answers is
 * "what has happened lately", and two hundred messages ordered oldest-first answer it
 * last. `total` comes back so the screen can say how much it is not showing rather than
 * pretending the page is the whole of it.
 */
export async function thread(user: UserDoc, numberParam: string, query: { skip?: string; limit?: string }) {
  const request = await readable(user, numberParam);
  const skip = Math.max(0, Number(query.skip ?? 0) || 0);
  const limit = Math.min(50, Math.max(1, Number(query.limit ?? 20) || 20));

  const filter = { request: request._id, kind: { $in: CORRESPONDENCE } };
  const [total, rows] = await Promise.all([
    Comment.countDocuments(filter),
    Comment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate("author", "name avatarUrl").lean(),
  ]);

  return {
    total,
    skip,
    messages: rows.map((c) => ({
      id: String(c._id),
      body: String(c.body),
      kind: String(c.kind ?? "NOTE"),
      createdAt: c.createdAt,
      author: (c.author as { name?: string } | null)?.name ?? "Apex",
      sentTo: ((c.sentTo as { name?: string; email?: string; line?: string }[]) ?? []).map((p) => ({
        name: p.name ?? "",
        email: p.email ?? "",
        line: p.line ?? "TO",
      })),
      attachments: ((c.attachments as { _id: unknown; filename: string; size?: number; contentType?: string }[]) ?? []).map((a) => ({
        id: String(a._id),
        filename: a.filename,
        size: a.size ?? 0,
        contentType: a.contentType ?? "application/octet-stream",
      })),
    })),
  };
}

/**
 * Every file on the request, as one list.
 *
 * Separate from the thread because that is how people look for them: "the spreadsheet
 * they sent in March" is a search through files, and finding it by scrolling a
 * conversation is the thing this exists to stop. Each one says which message it came
 * with, so the file still leads back to what was being said at the time.
 */
export async function files(user: UserDoc, numberParam: string) {
  const request = await readable(user, numberParam);
  const own = await Request.findById(request._id).select("attachments createdBy createdAt").populate("createdBy", "name").lean();
  const rows = await Comment.find({ request: request._id, kind: { $in: CORRESPONDENCE }, "attachments.0": { $exists: true } })
    .sort({ createdAt: -1 })
    .populate("author", "name")
    .lean();

  type Stored = { _id: unknown; filename: string; size?: number; contentType?: string; uploadedAt?: Date; uploadedBy?: unknown };
  const ownFiles = (own?.attachments as Stored[]) ?? [];
  const messageFiles = rows.flatMap((c) => ((c.attachments as Stored[]) ?? []).map((a) => ({ a, c })));

  /**
   * Who put each file here, rather than who owns the thing it hangs off.
   *
   * These are not the same person often enough to matter: anyone working a request can
   * attach to any message in its thread, and a request raised by one person collects
   * files from everyone afterwards. Reading the owner's name was quietly wrong every
   * time it differed, which is exactly the case somebody is looking at the list to settle.
   */
  const uploaders = [...ownFiles, ...messageFiles.map((m) => m.a)].map((a) => a.uploadedBy).filter(Boolean);
  const people = uploaders.length ? await User.find({ _id: { $in: uploaders } }).select("name").lean() : [];
  const nameOf = new Map(people.map((p) => [String(p._id), p.name]));
  const uploader = (a: Stored, fallback: string) => (a.uploadedBy && nameOf.get(String(a.uploadedBy))) || fallback;

  // What the request arrived with sits in the same list as everything sent since: a
  // person looking for "the file about this" does not care which of those it was.
  const onRequest = ownFiles.map((a) => ({
    id: String(a._id),
    messageId: "",
    filename: a.filename,
    size: a.size ?? 0,
    contentType: a.contentType ?? "application/octet-stream",
    kind: "REQUEST",
    author: uploader(a, (own?.createdBy as { name?: string } | null)?.name ?? ""),
    at: a.uploadedAt ?? (own?.createdAt as Date),
  }));

  return {
    files: [
      ...onRequest,
      ...messageFiles.map(({ a, c }) => ({
        id: String(a._id),
        messageId: String(c._id),
        filename: a.filename,
        size: a.size ?? 0,
        contentType: a.contentType ?? "application/octet-stream",
        kind: String(c.kind ?? "NOTE"),
        author: uploader(a, (c.author as { name?: string } | null)?.name ?? "Apex"),
        at: a.uploadedAt ?? (c.createdAt as Date),
      })),
    ],
  };
}
