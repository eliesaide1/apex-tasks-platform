// The emails the portal sends, and who gets them.
//
// Only the approval chain is emailed. Everything else — comments, meetings, RSVPs — stays
// an in-app notification, because an inbox that fills with portal noise stops being read,
// and these are the messages that need someone to act outside the app.
//
//   a task raised for someone  -> Gabriel, who is the only person who can approve it
//   Gabriel approves it        -> the person it is for; this is the first they hear of it
//   Gabriel rejects it         -> whoever raised it, with the reason
//   a task that skips approval -> the person it landed on, straight away
//   a request raised           -> its approvers (Gabriel or Elie)
//   a request opened by one of them -> the other approvers, so nothing opens unseen
//   a meeting is called            -> everybody invited, answerable from the email
//   a task's status changes        -> the admins, for the statuses set in Settings
//   a client follows up            -> the approvers and whoever holds the work
//   Apex replies to the client     -> the client's own people, copies as configured
//   a request is decided       -> its author, and its new owner on approval
//
// Every send is best-effort: an in-app Notification has already been written by the
// caller, so a mailbox being down never costs anyone the news.
import { User } from "../../Model";
import { config } from "../../Infrastructure/Config/config";
import { sendMail } from "../../Infrastructure/Email/mailer";
import type { Fact } from "../../Infrastructure/Email/layout";
import { htmlToText } from "../Shared/html";

type Ref = { toString(): string } | string | null | undefined;

/** Active recipients for a set of user ids, minus anyone without a mailbox. */
async function recipients(ids: Ref[]): Promise<{ id: string; name: string; email: string }[]> {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return [];
  const users = await User.find({ _id: { $in: unique }, active: true }).select("name email").lean();
  return users.filter((u) => u.email).map((u) => ({ id: String(u._id), name: u.name, email: u.email }));
}

/** Everyone who may approve tasks raised for other people, except the person who raised it. */
async function taskApprovers(authorId: Ref) {
  const users = await User.find({ active: true, canApproveTasks: true, _id: { $ne: String(authorId ?? "") } })
    .select("name email")
    .lean();
  return users.filter((u) => u.email).map((u) => ({ name: u.name, email: u.email }));
}

const link = (number: number) => `${config.appUrl}/tasks/${number}`;

/** "#12 Rebuild the pricing page" — how a request is named in every subject line. */
const ref = (r: { number: number; title: string }) => `#${r.number} ${r.title}`;

type RequestLike = { number: number; title: string };
type TaskLike = { title: string; dueDate?: Date | null; estimateMins?: number | null };

/** The facts worth putting above the button: what, where, when, how long. */
function taskFacts(task: TaskLike, request: RequestLike): Fact[] {
  const facts: Fact[] = [{ label: "Task", value: task.title }, { label: "Request", value: ref(request) }];
  if (task.dueDate) facts.push({ label: "Due", value: task.dueDate.toISOString().slice(0, 10) });
  if (task.estimateMins) facts.push({ label: "Estimate", value: `${Math.round((task.estimateMins / 60) * 100) / 100} h` });
  return facts;
}

/** A task's own line when somebody is told about several at once. */
function taskMeta(task: TaskLike): string | undefined {
  const bits: string[] = [];
  if (task.dueDate) bits.push(`due ${task.dueDate.toISOString().slice(0, 10)}`);
  if (task.estimateMins) bits.push(`${Math.round((task.estimateMins / 60) * 100) / 100} h`);
  return bits.length ? bits.join(" · ") : undefined;
}

/** Every message ends with the same way back into the portal. */
const open = (request: RequestLike, label = "Open the request") => ({ label, url: link(request.number) });

// ── Tasks raised for other people ──

/**
 * A task has been raised and is not posted yet. Only the approver is told; the assignees
 * must not learn about work that may never happen.
 *
 * Raising one task across several departments produces one task each, and one email
 * covering all of them — an approver facing four near-identical messages reads none of
 * them properly.
 */
export async function mailTaskRaised(opts: {
  task: TaskLike;
  request: RequestLike;
  author: { name: string };
  authorId: Ref;
  /** One per task created: which department it is for, and who holds it. */
  parts: { department: string | null; assigneeName: string | null }[];
}) {
  const to = await taskApprovers(opts.authorId);
  if (!to.length) return;
  const many = opts.parts.length > 1;
  const who = (p: { department: string | null; assigneeName: string | null }) =>
    p.department ? `${p.department} — ${p.assigneeName ?? "nobody yet"}` : (p.assigneeName ?? "nobody in particular");
  const raisedFor = many ? `${opts.parts.length} departments` : who(opts.parts[0] ?? { department: null, assigneeName: null });

  await sendMail({
    to: to.map((r) => r.email),
    subject: `Approve task for ${raisedFor}: ${opts.task.title}`,
    blocks: {
      heading: "A task is waiting for your approval",
      intro: `${opts.author.name} raised a task${many ? " across several departments" : ` for ${raisedFor}`}.`,
      facts: taskFacts(opts.task, opts.request),
      ...(many
        ? { listTitle: "One task each, so finishing one leaves the others open", list: opts.parts.map((p) => ({ title: who(p) })) }
        : {}),
      action: open(opts.request, "Approve or reject it"),
      note: "Nothing has been posted yet — nobody has been told, and it counts towards nobody's week until you approve it.",
    },
  });
}

/** Approved: the person it is for hears about it for the first time. */
export async function mailTaskApproved(opts: {
  task: TaskLike;
  request: RequestLike;
  approver: { name: string };
  /** Everybody on the task — a shared task is news to all of them. */
  assigneeIds: Ref[];
}) {
  const to = await recipients(opts.assigneeIds);
  if (!to.length) return;
  await sendMail({
    to: to.map((r) => r.email),
    subject: `New task for you: ${opts.task.title}`,
    blocks: {
      heading: "A new task is yours",
      intro: `${opts.approver.name} approved a task that has been assigned to you${to.length > 1 ? ` and ${to.length - 1} other${to.length > 2 ? "s" : ""}` : ""}.`,
      facts: taskFacts(opts.task, opts.request),
      action: open(opts.request, "Open the task"),
      note: "It is now on your week and counts towards your workload.",
    },
  });
}

/**
 * A task opened already approved — raised by somebody who skips approval, or created with
 * a request that opened straight away.
 *
 * There is no approval step coming to carry the news, so without this the person it landed
 * on would only ever find out by opening the portal. Sent as whoever opened it, so a reply
 * about work somebody has just been given reaches the person who gave it.
 *
 * One email per person, not per task: a request opening with three tasks for the same
 * person is one message listing the three. Nobody is emailed about a task they raised for
 * themselves — they already know.
 */
export async function mailTasksAssigned(opts: {
  request: RequestLike;
  author: { id?: string; name: string };
  /** Each task that just opened, with the person it landed on. */
  tasks: { task: TaskLike; assigneeId: Ref }[];
}) {
  const authorId = String(opts.author.id ?? "");
  const byPerson = new Map<string, TaskLike[]>();
  for (const { task, assigneeId } of opts.tasks) {
    const id = assigneeId ? String(assigneeId) : "";
    if (!id || id === authorId) continue;
    byPerson.set(id, [...(byPerson.get(id) ?? []), task]);
  }
  if (!byPerson.size) return;

  const people = await recipients([...byPerson.keys()]);
  const actor = (await recipients([opts.author.id]))[0];
  for (const person of people) {
    const tasks = byPerson.get(person.id) ?? [];
    if (!tasks.length) continue;
    const many = tasks.length > 1;
    await sendMail({
      to: [person.email],
      from: actor ? { name: actor.name, email: actor.email } : undefined,
      subject: many ? `${tasks.length} new tasks for you on ${ref(opts.request)}` : `New task for you: ${tasks[0]!.title}`,
      blocks: {
        heading: many ? "New tasks are yours" : "A new task is yours",
        intro: `${opts.author.name} opened ${many ? `${tasks.length} tasks` : "a task"} for you on ${ref(opts.request)}.`,
        ...(many
          ? { listTitle: "What has landed on you", list: tasks.map((t) => ({ title: t.title, meta: taskMeta(t) })) }
          : { facts: taskFacts(tasks[0]!, opts.request) }),
        action: open(opts.request, many ? "Open the request" : "Open the task"),
        note: "It is on your week now and counts towards your workload.",
      },
    });
  }
}

/** Rejected: only the person who raised it, with the reason they were given. */
export async function mailTaskRejected(opts: {
  task: TaskLike;
  request: RequestLike;
  approver: { name: string };
  authorId: Ref;
  note?: string | null;
}) {
  const to = await recipients([opts.authorId]);
  if (!to.length) return;
  await sendMail({
    to: to.map((r) => r.email),
    subject: `Task not approved: ${opts.task.title}`,
    blocks: {
      heading: "Your task was not approved",
      intro: `${opts.approver.name} did not approve the task you raised.`,
      facts: [
        { label: "Task", value: opts.task.title },
        { label: "Request", value: ref(opts.request) },
        { label: "Reason", value: opts.note?.trim() || "none given" },
      ],
      action: open(opts.request, "See the request"),
      note: "Nobody was assigned it and it never became work.",
    },
  });
}

/**
 * Somebody was named in a comment with /p or /d.
 *
 * The whole point of being mentioned is that you were not following this request, so the
 * email carries what you would otherwise have to go and find: who said it, what they
 * said, and what the request currently holds. The link lands on the request itself.
 *
 * A department mention reaches everyone in it; naming both a department and someone
 * inside it still sends one email, because the recipients are resolved together.
 */
export async function mailMentioned(opts: {
  request: RequestLike;
  author: { id?: string; name: string };
  comment: string;
  tasks: { title: string; status: string; assignee: string | null }[];
  userIds: Ref[];
}) {
  // Never email somebody about naming themselves.
  const to = (await recipients(opts.userIds)).filter((r) => r.email);
  if (!to.length) return;
  const actor = (await recipients([opts.author.id]))[0];

  const taskList = opts.tasks.length
    ? `\n\nWhat this request holds right now:\n${opts.tasks
        .map((t) => `  • ${t.title} — ${t.status}${t.assignee ? `, ${t.assignee}` : ""}`)
        .join("\n")}`
    : "\n\nThis request has no tasks on it yet.";

  await sendMail({
    to: to.map((r) => r.email),
    from: actor ? { name: actor.name, email: actor.email } : undefined,
    subject: `${opts.author.name} mentioned you on ${ref(opts.request)}`,
    blocks: {
      heading: `${opts.author.name} mentioned you`,
      intro: `On ${ref(opts.request)}.`,
      quote: opts.comment,
      listTitle: "What this request holds right now",
      list: opts.tasks.length
        ? opts.tasks.map((t) => ({ title: t.title, meta: `${t.status}${t.assignee ? ` · ${t.assignee}` : ""}` }))
        : [{ title: "No tasks on it yet" }],
      action: open(opts.request),
    },
  });
}

/**
 * Somebody moved a task, and the people answerable for delivery are told.
 *
 * Addressed by role rather than by a list of names: whoever is an admin on the day it
 * happens gets it, so a person who joins next month is covered from their first task
 * without anybody remembering to add them anywhere. The person who made the change is
 * left off — they already know, and a mailbox full of your own actions is the fastest
 * way to stop reading any of them.
 */
export async function mailTaskStatusChanged(opts: {
  request: RequestLike;
  task: { title: string };
  status: string;
  previous: string;
  actor: { id?: string; name: string };
}) {
  const admins = await User.find({ role: "ADMIN", active: true, _id: { $ne: String(opts.actor.id ?? "") } })
    .select("email")
    .lean();
  const to = admins.map((a) => a.email).filter(Boolean);
  if (!to.length) return;
  const actor = (await recipients([opts.actor.id]))[0];
  await sendMail({
    to,
    from: actor ? { name: actor.name, email: actor.email } : undefined,
    subject: `${ref(opts.request)} — ${opts.task.title} is ${opts.status.toLowerCase()}`,
    blocks: {
      heading: `${opts.task.title} — ${opts.status}`,
      intro: `${opts.actor.name} moved this on ${ref(opts.request)}: ${opts.request.title}.`,
      facts: [
        { label: "Was", value: opts.previous },
        { label: "Now", value: opts.status },
      ],
      action: open(opts.request),
    },
  });
}

// ── The workflow a request moves through ──

/**
 * Every phase step is reported to the admins — today the CEO, the Project Leader and the
 * CTO — so the three people answerable for delivery can see where work stands without
 * opening the portal. Addressed to the role, not to three names, so it keeps working when
 * someone joins, leaves or changes job.
 *
 * It is sent **as the person who took the step**, so it arrives under their name and a
 * reply goes back to them rather than into a shared mailbox — the admins are reading a
 * report from a colleague, not a notice from a system.
 */
export async function mailPhaseChanged(opts: {
  request: RequestLike;
  /** Short subject tail, e.g. "accepted — now in Planning". */
  headline: string;
  /** What happened, continuing from the actor's name. */
  detail: string;
  actor: { id?: string; name: string };
}) {
  const admins = await User.find({ role: "ADMIN", active: true }).select("name email").lean();
  const to = admins.map((a) => a.email).filter(Boolean);
  if (!to.length) return;
  const actor = (await recipients([opts.actor.id]))[0];
  await sendMail({
    to,
    // Copied to themselves so the step lands in their own inbox as a record, not only in
    // Sent. Dropped when they are an admin and already on the To line.
    cc: actor?.email,
    from: actor ? { name: actor.name, email: actor.email } : undefined,
    subject: `${ref(opts.request)} — ${opts.headline}`,
    blocks: {
      heading: `${ref(opts.request)} — ${opts.headline}`,
      intro: `${opts.actor.name} ${opts.detail}`,
      action: open(opts.request),
    },
  });
}

/**
 * The request's own status was changed by hand — Open, Waiting info, Done and so on, as
 * opposed to a phase step.
 *
 * Addressed to the person in charge of the request, because it is their work that just
 * changed underneath them, with the admins copied so the three answerable for delivery
 * keep the same view they get from the phases. Sent as whoever made the change, so a
 * reply reaches them and not a shared mailbox.
 */
export async function mailRequestStatusChanged(opts: {
  request: RequestLike;
  /** Human label, e.g. "Waiting info". */
  status: string;
  previous: string;
  ownerId: Ref;
  actor: { id?: string; name: string };
}) {
  const admins = await User.find({ role: "ADMIN", active: true }).select("email").lean();
  const actor = (await recipients([opts.actor.id]))[0];
  const owner = (await recipients([opts.ownerId]))[0];
  // With nobody in charge the admins are the audience, so the news still reaches someone.
  const cc = [...admins.map((a) => a.email), actor?.email].filter((e): e is string => !!e);
  const to = owner ? [owner.email] : cc;
  if (!to.length) return;
  await sendMail({
    to,
    cc: owner ? cc : undefined,
    from: actor ? { name: actor.name, email: actor.email } : undefined,
    subject: `${ref(opts.request)} — ${opts.status}`,
    blocks: {
      heading: `${ref(opts.request)} is now ${opts.status}`,
      intro: `${opts.actor.name} changed the status of this request.`,
      facts: [
        { label: "Was", value: opts.previous },
        { label: "Now", value: opts.status },
      ],
      action: open(opts.request),
    },
  });
}

/**
 * A client chasing one of their own requests.
 *
 * The first message in this portal that comes from outside Apex, which is why it is
 * addressed the way a forwarded question is: to the two people answerable for delivery
 * and to whoever is actually holding the work, with a reply going back to the client
 * rather than into a shared mailbox nobody owns.
 *
 * Their address is not on our domain, so the From falls back to the shared mailbox on
 * its own (see mailer.ts) and their name is said in the heading instead.
 */
export async function mailClientFollowUp(opts: {
  request: RequestLike;
  from: { name: string; email: string };
  message: string;
  to: { name: string; email: string }[];
  cc: { name: string; email: string }[];
  bcc: { name: string; email: string }[];
}) {
  const addresses = (list: { email: string }[]) => list.filter((r) => r.email).map((r) => r.email);
  const to = addresses(opts.to);
  const cc = addresses(opts.cc);
  if (!to.length && !cc.length) return;
  await sendMail({
    // With nobody holding the work yet, the people copied become the ones addressed:
    // a message with only a Cc line reaches everyone it should and looks like it was
    // meant for nobody.
    to: to.length ? to : cc,
    cc: to.length ? cc : undefined,
    bcc: addresses(opts.bcc),
    from: opts.from,
    subject: `${ref(opts.request)} — follow-up from ${opts.from.name}`,
    blocks: {
      heading: `${opts.from.name} followed up on ${ref(opts.request)}`,
      intro: opts.request.title,
      // The message is rich text written in the portal, already sanitised there. The
      // plain part gets the same words with the markup taken off.
      quote: htmlToText(opts.message),
      quoteHtml: opts.message,
      action: open(opts.request),
      note: "Replying to this email answers the client directly. The message is also on the request.",
    },
  });
}

/**
 * Apex answering the client, from the request itself.
 *
 * The mirror of a follow-up, and sent the same way: as the person who wrote it, so a
 * reply from the client reaches them rather than a shared mailbox — and falling back to
 * the shared From on its own, since no client address is on our domain.
 */
export async function mailApexReply(opts: {
  request: RequestLike;
  from: { name: string; email: string };
  message: string;
  to: { name: string; email: string }[];
  cc: { name: string; email: string }[];
  bcc: { name: string; email: string }[];
}) {
  const addresses = (list: { email: string }[]) => list.filter((r) => r.email).map((r) => r.email);
  const to = addresses(opts.to);
  if (!to.length) return;
  await sendMail({
    to,
    cc: addresses(opts.cc),
    bcc: addresses(opts.bcc),
    from: opts.from,
    subject: `${ref(opts.request)} — ${opts.request.title}`,
    blocks: {
      heading: `A reply on ${ref(opts.request)}`,
      intro: `${opts.from.name} answered your message about ${opts.request.title}.`,
      quote: htmlToText(opts.message),
      quoteHtml: opts.message,
      action: open(opts.request, "Open it in your portal"),
      note: "Replying to this email reaches them directly, and your reply is kept on the request.",
    },
  });
}

// ── New requests ──

/** A new request is waiting on its approvers (Gabriel or Elie). */
export async function mailRequestRaised(opts: {
  request: RequestLike & { description?: string | null };
  author: { name: string };
  approvers: { name: string; email: string }[];
  taskCount: number;
}) {
  const to = opts.approvers.filter((a) => a.email);
  if (!to.length) return;
  await sendMail({
    to: to.map((r) => r.email),
    subject: `Approve request ${ref(opts.request)}`,
    blocks: {
      heading: "A new request is waiting for approval",
      intro: `${opts.author.name} raised ${ref(opts.request)}.`,
      ...(opts.request.description ? { quote: opts.request.description } : {}),
      facts: [{ label: "Tasks on it", value: String(opts.taskCount) }],
      action: open(opts.request, "Approve or reject it"),
      note: "Until it is approved it is not work: it stays out of the workload, out of everyone's week, and its phases do not open.",
    },
  });
}

/**
 * A request that opened without an approval step, because the person who raised it is an
 * approver. Sent to the other approvers — the CEO, in practice.
 *
 * Nothing is being asked of them: it is already open and the work has already landed on
 * someone. That is exactly why it is sent. The one case where approval was skipped was
 * also the one case nobody was told about, which made "it never needed approving" and "it
 * was never seen" indistinguishable from the outside.
 */
export async function mailRequestOpened(opts: {
  request: RequestLike & { description?: string | null };
  author: { name: string };
  approvers: { name: string; email: string }[];
  taskCount: number;
}) {
  const to = opts.approvers.filter((a) => a.email);
  if (!to.length) return;
  await sendMail({
    to: to.map((r) => r.email),
    subject: `${ref(opts.request)} opened without approval`,
    blocks: {
      heading: "A request opened without approval",
      intro: `${opts.author.name} raised ${ref(opts.request)}. It opened straight away, because they can approve requests.`,
      ...(opts.request.description ? { quote: opts.request.description } : {}),
      facts: [{ label: "Tasks on it", value: String(opts.taskCount) }],
      action: open(opts.request),
      note: "Nothing is waiting on you — the work is already open. This is so you know it is.",
    },
  });
}

/** Approved: the author, and the owner it has landed with. */
export async function mailRequestApproved(opts: {
  request: RequestLike;
  approver: { name: string };
  authorId: Ref;
  ownerId: Ref;
}) {
  const to = await recipients([opts.authorId, opts.ownerId]);
  if (!to.length) return;
  await sendMail({
    to: to.map((r) => r.email),
    subject: `Request approved: ${ref(opts.request)}`,
    blocks: {
      heading: "Request approved",
      intro: `${opts.approver.name} approved ${ref(opts.request)}.`,
      action: open(opts.request),
      note: "It is now live work: its tasks count towards the week and workload, and its Acceptance phase is open.",
    },
  });
}

/**
 * Rejected — the author alone, from the shared mailbox.
 *
 * Not the person who would have owned it: approval is what makes a request somebody's
 * work, so a rejected one never became theirs and there is nothing to tell them about.
 * They hear about a request when it is approved, not before.
 */
export async function mailRequestRejected(opts: {
  request: RequestLike;
  approver: { name: string };
  authorId: Ref;
  note?: string | null;
}) {
  const to = await recipients([opts.authorId]);
  if (!to.length) return;
  await sendMail({
    to: to.map((r) => r.email),
    subject: `Request not approved: ${ref(opts.request)}`,
    blocks: {
      heading: "Request not approved",
      intro: `${opts.approver.name} did not approve ${ref(opts.request)}.`,
      facts: [{ label: "Reason", value: opts.note?.trim() || "none given" }],
      action: open(opts.request, "See the request"),
      note: "Nothing has been assigned and no work follows from it. The record is kept so the decision stays visible, but it never became work.",
    },
  });
}

// ── Meetings ──

/**
 * An invitation, carrying everything the meeting card shows.
 *
 * The agenda is in it rather than behind a link, because the question somebody answers
 * from their inbox is "do I need to be at this?" and that is answered by the agenda. The
 * two buttons answer it in one click: the link is signed and says which meeting, which
 * person and which answer, so clicking it records the same RSVP the portal would.
 */
export async function mailMeetingInvite(opts: {
  to: { name: string; email: string };
  kind: "new" | "updated" | "cancelled";
  meeting: {
    title: string;
    purpose?: string | null;
    agenda?: string | null;
    when: string;
    /** Their own zone, when it is not the one the meeting is anchored to. */
    alsoWhen?: string | null;
    location?: string | null;
    organizer: string;
    attendees: string[];
  };
  confirmUrl?: string;
  declineUrl?: string;
  openUrl: string;
}) {
  if (!opts.to.email) return;
  const m = opts.meeting;
  const cancelled = opts.kind === "cancelled";
  const facts: Fact[] = [
    { label: "When", value: m.when },
    ...(m.alsoWhen ? [{ label: "Your time", value: m.alsoWhen }] : []),
    ...(m.location ? [{ label: "Where", value: m.location }] : []),
    { label: "Called by", value: m.organizer },
    { label: "Who is invited", value: m.attendees.join(", ") },
  ];

  await sendMail({
    to: opts.to.email,
    subject: `${cancelled ? "Cancelled" : opts.kind === "updated" ? "Updated" : "Meeting"}: ${m.title} — ${m.when}`,
    blocks: {
      heading: cancelled ? `${m.title} is cancelled` : m.title,
      intro: cancelled
        ? `${m.organizer} cancelled this. Nothing is needed from you.`
        : m.purpose || `${m.organizer} would like you there.`,
      facts,
      // The agenda as written, so the mail says what the meeting is for rather than
      // asking somebody to open a page to find out.
      ...(m.agenda && !cancelled ? { quote: m.agenda } : {}),
      ...(cancelled || !opts.confirmUrl || !opts.declineUrl
        ? { action: { label: "Open the schedule", url: opts.openUrl } }
        : {
            actions: [
              { label: "Confirm", url: opts.confirmUrl },
              { label: "Decline", url: opts.declineUrl, tone: "secondary" as const },
            ],
          }),
      note: cancelled
        ? "It has been taken off the schedule."
        : "Answering here is the same as answering in the portal — your reply shows on the meeting either way.",
    },
  });
}
