// Tasks feature helpers: week maths, input schemas (zod) and serialisers.
import { z } from "zod";
import { Request } from "../../Model";
import { notFound } from "../Common/errors";
import { zDate, zId, zIdList, zRef, zText } from "../Common/validation";
import { canAttachToTask, canEditRequest, canEditTask, canManageTasks } from "../Common/permissions";
import { PRIORITIES, REQUEST_TYPES } from "../Shared/constants";

const DAY_MS = 86_400_000;

/** Any date -> the Monday (UTC midnight) of its calendar week. */
export function toMonday(date: Date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY_MS);
}

/** Hours from a form field ("1.5", 1.5, "", null) -> minutes or null. */
export const zEstimate = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((v, ctx) => {
    if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 1000) {
      ctx.addIssue({ code: "custom", message: "Estimates must be a number of hours." });
      return z.NEVER;
    }
    return Math.round(n * 60);
  });

export const requestInput = z.object({
  project: z.string({ error: "Choose a project." }).min(1, "Choose a project.").pipe(zId),
  // Optional here so the requests raised before clients existed can still be edited and
  // given one; raising a *new* request without a client is refused (see createInput).
  client: zRef,
  title: z.string().trim().min(1, "Title is required.").max(200),
  description: zText(5000),
  type: z.enum(REQUEST_TYPES).default("TASK"),
  priority: z.enum(PRIORITIES).default("MEDIUM"),
  dueDate: zDate,
});

export const taskInput = z.object({
  // Written in a wrapping textarea, so it can run to a sentence and contain line breaks.
  // Collapsed to one line here: the title is what every list, tree and report shows.
  title: z
    .string()
    .transform((v) => v.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1, "Task title is required.").max(500)),
  kind: z.string().trim().min(1).max(40).default("General"),
  assignees: zIdList,
  estimateHours: zEstimate,
  dueDate: zDate,
  plannedWeek: zDate.transform((d) => (d ? toMonday(d) : null)),
  blocker: zText(500),
  description: zText(5000),
  // Raise the same task for several departments at once. Each one gets its own task.
  departments: z.array(zId).max(10).optional().default([]),
});

/** Map validated task input to model fields. `departments` fans out into separate tasks. */
export function taskFields(t: z.infer<typeof taskInput>) {
  const { estimateHours, departments: _departments, ...rest } = t;
  return { ...rest, estimateMins: estimateHours };
}

/** Load a request by its #number or throw 404. */
export async function findRequest(numberParam: string) {
  const number = Number(numberParam);
  if (!Number.isInteger(number) || number < 1) throw notFound("Request not found");
  const r = await Request.findOne({ number });
  if (!r) throw notFound("Request not found");
  return r;
}

// ── Serialisers (lean docs -> lean JSON) ──

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Lean = Record<string, any>;

export const idOf = (v: unknown) => (v ? String((v as Lean)._id ?? v) : null);

export function userLite(u: Lean | null | undefined) {
  if (!u || !u._id) return null;
  return { id: String(u._id), name: u.name as string, avatarUrl: (u.avatarUrl as string) ?? null, title: (u.title as string) ?? undefined };
}

export function deptLite(d: Lean | null | undefined) {
  if (!d || !d._id) return null;
  return { id: String(d._id), name: d.name as string, color: (d.color as string) ?? "#64748b" };
}

/** A client as every request shows it: the name, and the colour it is drawn in. */
export function clientLite(c: Lean | null | undefined) {
  if (!c || typeof c !== "object" || !("name" in c)) return null;
  return { id: String((c as Lean)._id), name: String((c as Lean).name), color: ((c as Lean).color as string) ?? null };
}

export function projectLite(p: Lean | null | undefined) {
  if (!p || !p._id) return null;
  return { id: String(p._id), code: p.code as string, name: p.name as string, color: p.color as string };
}

type Viewer = { id?: string; role: string; canApproveRequests?: boolean; canApproveTasks?: boolean };

/**
 * Tasks a person may see. Approved ones are everyone's; a pending one is visible only to
 * whoever raised it and to whoever can approve it — never to the assignee, who must not
 * learn about work that has not been posted yet.
 */
export function visibleTaskFilter(viewer: { id?: string; canApproveTasks?: boolean }) {
  if (viewer.canApproveTasks) return { $or: [{ "approval.status": "APPROVED" }, { "approval.status": "PENDING" }] };
  return { $or: [{ "approval.status": "APPROVED" }, { "approval.status": "PENDING", createdBy: viewer.id }] };
}

/** Approval state of a task, plus whether this viewer may decide it. */
export function serializeTaskApproval(t: Lean, viewer?: Viewer) {
  const a = (t.approval ?? {}) as Lean;
  const status = (a.status as string) ?? "APPROVED";
  const isAuthor = viewer ? idOf(t.createdBy) === viewer.id : false;
  return {
    status,
    note: (a.note as string) ?? null,
    decidedAt: a.decidedAt ?? null,
    canDecide: status === "PENDING" && !!viewer?.canApproveTasks && !isAuthor,
  };
}

export function serializeTask(t: Lean, viewer?: Viewer) {
  return {
    id: String(t._id),
    title: t.title,
    description: t.description ?? null,
    kind: t.kind,
    status: t.status,
    estimateMins: t.estimateMins ?? null,
    dueDate: t.dueDate ?? null,
    plannedWeek: t.plannedWeek ?? null,
    blocker: t.blocker ?? null,
    order: t.order ?? 0,
    completedAt: t.completedAt ?? null,
    createdAt: t.createdAt,
    assignees: ((t.assignees as Parameters<typeof userLite>[0][]) ?? []).map(userLite).filter(Boolean),
    department: deptLite(t.department),
    approval: serializeTaskApproval(t, viewer),
    attachments: ((t.attachments ?? []) as Lean[]).map((a) => ({
      id: String(a._id),
      filename: a.filename as string,
      contentType: (a.contentType as string) ?? "application/octet-stream",
      size: (a.size as number) ?? 0,
      uploadedBy: idOf(a.uploadedBy),
      uploadedAt: a.uploadedAt ?? null,
    })),
    // canEdit: may change the status; canManage: may edit the task's details or delete it;
    // canAttach: may add and open files, which includes whoever raised the task.
    canEdit: viewer ? canEditTask(viewer, { assignees: t.assignees }) : undefined,
    canManage: viewer ? canManageTasks(viewer) : undefined,
    canAttach: viewer ? canAttachToTask(viewer, { assignees: t.assignees, createdBy: idOf(t.createdBy) }) : undefined,
  };
}

/** Phase state for the client: what is filled in, what is open, what has been done. */
export function serializePhases(r: Lean) {
  const p = (r.phases ?? {}) as Lean;
  const a = (p.acceptance ?? {}) as Lean;
  const an = (p.analysis ?? {}) as Lean;
  const d = (p.development ?? {}) as Lean;
  const acceptance = {
    activated: !!a.activated,
    status: (a.status as string) ?? "PENDING",
    acceptAs: (a.acceptAs as string) ?? null,
    requestType: (a.requestType as string) ?? null,
    actedAt: a.actedAt ?? null,
  };
  const analysis = {
    activated: !!an.activated,
    status: (an.status as string) ?? "PENDING",
    deliveryDate: an.deliveryDate ?? null,
    analysisHours: (an.analysisHours as number) ?? null,
    developmentHours: (an.developmentHours as number) ?? null,
    actedAt: an.actedAt ?? null,
  };
  const development = {
    activated: !!d.activated,
    status: (d.status as string) ?? "PENDING",
    reviewAt: d.reviewAt ?? null,
    actedAt: d.actedAt ?? null,
  };
  // Support closes at acceptance, so nothing downstream opens for it.
  const movesOn = acceptance.status === "ACCEPTED" && acceptance.acceptAs !== "SUPPORT";
  return {
    acceptance: { ...acceptance, open: true },
    analysis: { ...analysis, open: movesOn },
    development: { ...development, open: movesOn && analysis.status === "FINALIZED" },
  };
}

/** Approval state, plus whether this viewer is allowed to decide it. */
export function serializeApproval(r: Lean, viewer?: Viewer) {
  const a = (r.approval ?? {}) as Lean;
  const status = (a.status as string) ?? "APPROVED";
  const isAuthor = viewer ? idOf(r.createdBy) === viewer.id : false;
  return {
    status,
    auto: !!a.auto,
    bypassed: !!a.bypassed,
    note: (a.note as string) ?? null,
    decidedBy: idOf(a.decidedBy),
    decidedAt: a.decidedAt ?? null,
    // Nobody decides their own, whatever their role.
    canDecide: status === "PENDING" && !!viewer?.canApproveRequests && !isAuthor,
  };
}

export function serializeRequest(r: Lean, viewer?: Viewer) {
  return {
    id: String(r._id),
    number: r.number as number,
    title: r.title as string,
    description: r.description ?? null,
    type: r.type,
    priority: r.priority,
    status: r.status,
    dueDate: r.dueDate ?? null,
    closedAt: r.closedAt ?? null,
    createdAt: r.createdAt,
    project: projectLite(r.project),
    client: clientLite(r.client),
    /**
     * What the team doing this work calls a review finding — a bug, or a correction.
     * Carried on the request so the screen asks nothing extra to use the right word.
     */
    findingLabel: (((r.project as Lean)?.department as Lean)?.findingLabel as string) ?? "BUG",
    // Delivered and waiting to be tested, or signed off. Shown so a request can say which
    // of those it is rather than the approval page being the only place it is visible.
    signOff: ((r.signOff as Lean)?.status as string) ?? "NONE",
    owner: userLite(r.owner),
    createdBy: userLite(r.createdBy),
    approval: serializeApproval(r, viewer),
    phases: serializePhases(r),
    canEdit: viewer ? canEditRequest(viewer, { owner: idOf(r.owner), createdBy: idOf(r.createdBy) }) : undefined,
  };
}

export const USER_FIELDS = "name avatarUrl title";
