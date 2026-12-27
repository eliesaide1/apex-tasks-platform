// Bugs raised against a request.
//
// Who may do what follows who actually knows the answer, rather than rank. Anybody who
// can see the request may raise a bug — the person who finds one is usually the person
// testing, not an admin, and a bug nobody can file is a bug reported by WhatsApp. Editing
// is open to the same people for the same reason: the tester corrects what they saw, the
// developer fills in what they changed, and making either wait for an admin is how the
// register stops being written in.
import { z } from "zod";
import { Bug, Request, Task, User, type UserDoc } from "../../Model";
import { badRequest, notFound } from "../Common/errors";
import { parse, zRef, zText } from "../Common/validation";
import { logActivity, notify } from "../Common/activity";
import { isId } from "../../Infrastructure/Database/database";
import { BUG_ENVIRONMENTS, BUG_SEVERITIES, BUG_STATUSES, BUG_TYPES } from "../Shared/constants";
import { findRequest } from "./TaskMappers";
import { reopenForFix, requestAccess } from "./RequestService";

const bugInput = z.object({
  type: z.enum(BUG_TYPES).default("ERROR"),
  severity: z.enum(BUG_SEVERITIES).default("MEDIUM"),
  status: z.enum(BUG_STATUSES).default("OPEN"),
  environment: z.enum(BUG_ENVIRONMENTS).default("QA"),
  dbEnvironment: z.enum(BUG_ENVIRONMENTS).default("QA"),
  release: zText(120),
  bugPath: zText(200),
  programPath: zText(200),
  testDetails: z.string().trim().min(1, "Say what was done and what happened.").max(5000),
  devDetails: zText(5000),
  retestDetails: zText(5000),
  devUser: zRef,
  /** The task this is about, when it is about one of them. */
  task: zRef,
});

const toPerson = (u: unknown) => {
  const p = u as { _id?: unknown; name?: string } | null;
  return p && p.name ? { id: String(p._id), name: p.name } : null;
};

function serialize(b: Record<string, unknown>) {
  return {
    id: String(b._id),
    number: b.number as number,
    type: b.type as string,
    severity: b.severity as string,
    status: b.status as string,
    environment: b.environment as string,
    dbEnvironment: b.dbEnvironment as string,
    release: (b.release as string) ?? null,
    bugPath: (b.bugPath as string) ?? null,
    programPath: (b.programPath as string) ?? null,
    testDetails: (b.testDetails as string) ?? "",
    task: b.task ? String(b.task) : null,
    devDetails: (b.devDetails as string) ?? null,
    retestDetails: (b.retestDetails as string) ?? null,
    devUser: toPerson(b.devUser),
    createdBy: toPerson(b.createdBy),
    createdAt: b.createdAt as Date,
    solvedAt: (b.solvedAt as Date) ?? null,
    closedAt: (b.closedAt as Date) ?? null,
    attachments: ((b.attachments as { _id: unknown; filename: string; size?: number }[]) ?? []).map((a) => ({
      id: String(a._id),
      filename: a.filename,
      size: a.size ?? 0,
    })),
  };
}

/** The request, if this person may see it at all. */
async function load(user: UserDoc, numberParam: string) {
  const found = await findRequest(numberParam);
  await requestAccess(user, found);
  return found;
}

export async function listBugs(user: UserDoc, numberParam: string, query: Record<string, string | undefined>) {
  const request = await load(user, numberParam);
  const filter: Record<string, unknown> = { request: request._id };
  if (query.status && (BUG_STATUSES as readonly string[]).includes(query.status)) filter.status = query.status;
  if (query.severity && (BUG_SEVERITIES as readonly string[]).includes(query.severity)) filter.severity = query.severity;
  if (query.devUser && isId(query.devUser)) filter.devUser = query.devUser;
  // One box that searches what people actually remember: a phrase from what was seen or
  // from what was done, rather than a field they would have to guess first.
  if (query.q?.trim()) {
    const rx = new RegExp(query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ testDetails: rx }, { devDetails: rx }, { bugPath: rx }, { release: rx }];
  }

  const [bugs, open] = await Promise.all([
    Bug.find(filter).sort({ number: -1 }).populate("devUser", "name").populate("createdBy", "name").lean(),
    Bug.countDocuments({ request: request._id, status: { $nin: ["CLOSED", "REJECTED"] } }),
  ]);
  return { bugs: bugs.map(serialize), open };
}

export async function createBug(user: UserDoc, numberParam: string, input: unknown) {
  const request = await load(user, numberParam);
  const body = parse(bugInput, input);
  if (body.devUser && !(await User.exists({ _id: body.devUser, active: true }))) throw badRequest("Choose somebody who still works here.");

  // Numbered within the request. Read-then-write races would need a counter per request;
  // two bugs filed in the same instant is not a thing that happens to a team of eight,
  // and the unique index catches it if it ever does.
  /**
   * A finding about a task puts that task back on somebody's list.
   *
   * Delivery marks everything done; if what was delivered is wrong, the task that carried
   * it is not done. Leaving it finished means a reopened request whose work all still
   * reads as complete, which nobody picks up.
   */
  if (body.task) {
    const task = await Task.findOne({ _id: body.task, request: request._id });
    if (!task) throw badRequest("That task is not on this request.");
    if (task.status === "DONE") {
      task.status = "TODO";
      task.completedAt = undefined;
      await task.save();
    }
  }

  const last = await Bug.findOne({ request: request._id }).sort({ number: -1 }).select("number").lean();
  const bug = await Bug.create({
    ...body,
    request: request._id,
    number: (last?.number ?? 0) + 1,
    createdBy: user._id,
    solvedAt: body.status === "SOLVED" ? new Date() : undefined,
    closedAt: body.status === "CLOSED" ? new Date() : undefined,
  });

  const link = `/tasks/${request.number}`;
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: request.number,
    action: "created",
    summary: `raised bug ${bug.number} on #${request.number}`,
    link,
  });
  // Finding a bug while testing a delivery is the rejection. Asking for a second click
  // afterwards is how a request sits on the approval page with an open bug against it.
  await reopenForFix(user, request._id, `bug ${bug.number} found while testing`);
  if (body.devUser) {
    await notify({ user: body.devUser, actor: user.id, title: `Bug ${bug.number} on #${request.number}`, body: body.testDetails.slice(0, 120), link });
  }
  return { id: bug.id, number: bug.number };
}

export async function updateBug(user: UserDoc, id: string, input: unknown) {
  if (!isId(id)) throw notFound("Bug not found.");
  const bug = await Bug.findById(id);
  if (!bug) throw notFound("Bug not found.");
  const request = await Request.findById(bug.request).select("number title owner project createdBy");
  if (!request) throw notFound("Bug not found.");
  await requestAccess(user, request);

  const body = parse(bugInput, input);
  if (body.devUser && !(await User.exists({ _id: body.devUser, active: true }))) throw badRequest("Choose somebody who still works here.");

  const wasStatus = bug.status;
  const previousDev = String(bug.devUser ?? "");
  bug.set(body);
  // Stamped when it first reaches each state, not re-stamped on every save: "when was
  // this solved" should survive somebody fixing a typo in it afterwards.
  if (body.status === "SOLVED" && wasStatus !== "SOLVED") bug.solvedAt = new Date();
  if (body.status === "CLOSED" && wasStatus !== "CLOSED") bug.closedAt = new Date();
  await bug.save();

  const link = `/tasks/${request.number}`;
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: request.number,
    action: "updated",
    summary:
      wasStatus === bug.status
        ? `updated bug ${bug.number} on #${request.number}`
        : `moved bug ${bug.number} on #${request.number} to ${bug.status.toLowerCase().replace("_", " ")}`,
    link,
  });
  if (body.devUser && body.devUser !== previousDev) {
    await notify({ user: body.devUser, actor: user.id, title: `Bug ${bug.number} on #${request.number}`, body: bug.testDetails.slice(0, 120), link });
  }
}

export async function deleteBug(user: UserDoc, id: string) {
  if (!isId(id)) throw notFound("Bug not found.");
  const bug = await Bug.findById(id);
  if (!bug) throw notFound("Bug not found.");
  const request = await Request.findById(bug.request).select("number owner project createdBy");
  if (!request) throw notFound("Bug not found.");
  await requestAccess(user, request);

  const number = bug.number;
  await bug.deleteOne();
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: request.number,
    action: "deleted",
    summary: `deleted bug ${number} from #${request.number}`,
    link: `/tasks/${request.number}`,
  });
}
