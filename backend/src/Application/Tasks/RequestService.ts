// Requests (tickets) and their comments. Requests are addressed by `number` (#id).
import { z } from "zod";
import {
  Activity,
  Client,
  Comment,
  Notification,
  Project,
  Request,
  Task,
  User,
  nextRequestNumber,
  type UserDoc,
} from "../../Model";
import { badRequest, forbidden, notFound } from "../Common/errors";
import { parse, zId } from "../Common/validation";
import {
  canEditRequest,
  canManageTasks,
  canSeeAllTasks,
  sameId,
} from "../Common/permissions";
import { logActivity, notify } from "../Common/activity";
import {
  mailMentioned,
  mailRequestOpened,
  mailRequestRaised,
  mailRequestStatusChanged,
  mailTasksAssigned,
} from "../Common/mail";
import { isId } from "../../Infrastructure/Database/database";
import {
  REQUEST_STATUSES,
  REQUEST_STATUS_LABELS,
  TASK_STATUS_LABELS,
} from "../Shared/constants";
import { dropAttachments } from "./AttachmentCleanup";
import { completeTasksOf } from "./TaskCompletion";
import { approvalOnCreate, approversFor } from "./ApprovalService";
import {
  USER_FIELDS,
  deptLite,
  findRequest,
  idOf,
  requestInput,
  serializeRequest,
  visibleTaskFilter,
  serializeTask,
  taskFields,
  taskInput,
  userLite,
  type Lean,
} from "./TaskMappers";
import { getProjectTeam } from "./ProjectTeam";

/**
 * Who may open a request: admins, its owner and creator see everything; people with a
 * task in it see only their own tasks. Anyone else gets a 404 (the request isn't revealed).
 *
 * Your connection to the request is the whole test, and the project's department is not
 * part of it. It used to be checked first, which meant a request you raised yourself in
 * another department's project answered 404 the moment you created it — and raising one
 * for another department is exactly what anyone being able to raise a request is for.
 * The check was never doing more than that: every path past it was owner, creator or
 * assignee anyway, so all it could do was deny people who were one of the three.
 */
export async function requestAccess(
  user: UserDoc,
  r: { _id: unknown; project?: unknown; owner?: unknown; createdBy?: unknown },
) {
  if (canSeeAllTasks(user)) return { full: true };
  if (sameId(idOf(r.owner), user.id) || sameId(idOf(r.createdBy), user.id))
    return { full: true };
  if (await Task.exists({ request: r._id, assignees: user.id }))
    return { full: false };
  // Naming somebody in a comment is an invitation: the email it sends links straight
  // here, so without this the link would answer 404 to the person it was sent to.
  if (await Comment.exists({ request: r._id, "mentions.users": user.id }))
    return { full: true };
  throw notFound("Request not found");
}

export async function assertRefs(input: {
  project?: string | null;
  client?: string | null;
  owner?: string | null;
  assignees?: (string | null)[];
}) {
  if (input.project && !(await Project.exists({ _id: input.project })))
    throw badRequest("Choose a valid project.");
  if (input.client && !(await Client.exists({ _id: input.client })))
    throw badRequest("Choose a valid client.");
  const people = [input.owner, ...(input.assignees ?? [])].filter(
    (v): v is string => !!v,
  );
  if (people.length) {
    const found = await User.countDocuments({
      _id: { $in: [...new Set(people)] },
    });
    if (found !== new Set(people).size)
      throw badRequest("Choose a valid person.");
  }
}

// ── Tree listing ──

export async function listTree(
  user: UserDoc,
  q: Record<string, string | undefined>,
) {
  const personParam = q.person ?? "all";
  const seeAll = canSeeAllTasks(user);
  // Without full access, the tree is always limited to the viewer's own work.
  const personId =
    !seeAll || personParam === "me"
      ? user.id
      : personParam === "all" || !personParam
        ? null
        : personParam;
  if (personId && !isId(personId)) throw badRequest("Invalid person");
  const show = q.show ?? "open";

  const filter: Lean = {};
  if (q.project) {
    if (!isId(q.project)) throw badRequest("Invalid project");
    filter.project = q.project;
  }
  // No department restriction: outside the admins `personId` has already been forced to
  // the viewer, so the tree holds only their own work either way. Restricting by project
  // on top of that hid requests they raised themselves for another department — the one
  // thing it changed, and the wrong one.
  let personFilter: Lean | null = null;
  if (personId) {
    const requestIds = await Task.distinct("request", { assignees: personId });
    personFilter = {
      $or: [
        { owner: personId },
        { _id: { $in: requestIds } },
        ...(seeAll ? [] : [{ createdBy: personId }]),
      ],
    };
  }
  // Not-yet-approved requests are not work: they stay out of the tree for everyone except
  // the people who can act on them — the author, and whoever may approve it.
  const approvalFilter: Lean = user.canApproveRequests
    ? {
        $or: [
          { "approval.status": "APPROVED" },
          { "approval.status": "PENDING" },
        ],
      }
    : {
        $or: [
          { "approval.status": "APPROVED" },
          { "approval.status": "PENDING", createdBy: user.id },
        ],
      };

  /**
   * Both narrowings are `$or`s, so they have to be combined under `$and` rather than
   * spread into one object: two `$or` keys cannot coexist there, the later one silently
   * wins, and the one that lost was the person filter — which widened a member's tree to
   * every approved request in the company, titles, owners and due dates included.
   */
  const scope: Lean[] = personFilter ? [personFilter] : [];

  const statusFilter: Lean =
    show === "open"
      ? { status: { $nin: ["DONE", "CANCELLED"] } }
      : (REQUEST_STATUSES as readonly string[]).includes(show)
        ? { status: show }
        : {};

  const [requests, waitingInfo, waitingPrereq] = await Promise.all([
    Request.find({
      ...filter,
      ...statusFilter,
      $and: [...scope, approvalFilter],
    })
      .sort({ number: -1 })
      .populate("project", "code name color")
      .populate("client", "name color")
      .populate("owner", "name avatarUrl")
      .lean(),
    Request.countDocuments({
      ...filter,
      status: "WAITING_INFO",
      ...(scope.length ? { $and: scope } : {}),
    }),
    Request.countDocuments({
      ...filter,
      status: "WAITING_PREREQ",
      ...(scope.length ? { $and: scope } : {}),
    }),
  ]);

  const tasks = await Task.find({
    request: { $in: requests.map((r) => r._id) },
    ...visibleTaskFilter(user),
  })
    .sort({ order: 1, createdAt: 1 })
    .select("title status dueDate assignees department request order")
    .populate("assignees", "name avatarUrl")
    .populate("department", "name color")
    .lean();
  const byRequest = new Map<string, Lean[]>();
  for (const t of tasks) {
    const k = String(t.request);
    byRequest.set(k, [...(byRequest.get(k) ?? []), t]);
  }

  return {
    scope: seeAll ? "all" : "mine",
    waitingInfo,
    waitingPrereq,
    requests: requests.map((r) => {
      let rt = byRequest.get(String(r._id)) ?? [];
      // With a person filter, show only that person's tasks unless they own (or, for
      // non-admins, created) the request.
      const full =
        sameId(idOf(r.owner), personId) ||
        (!seeAll && sameId(idOf(r.createdBy), user.id));
      if (personId && !full)
        rt = rt.filter((t) => ((t.assignees as unknown[]) ?? []).some((a) => sameId(idOf(a), personId)));
      return {
        ...serializeRequest(r, user),
        tasks: rt.map((t) => ({
          id: String(t._id),
          title: t.title,
          status: t.status,
          dueDate: t.dueDate ?? null,
          assignees: ((t.assignees as Parameters<typeof userLite>[0][]) ?? []).map(userLite).filter(Boolean),
          department: deptLite(t.department),
        })),
      };
    }),
  };
}

// ── Create ──

const createInput = requestInput.extend({
  tasks: z.array(taskInput).max(50).default([]),
  // Required when raising one, unlike on edit: every new request is for somebody, and the
  // moment it is being written is the only moment anybody knows who without asking.
  client: z
    .string({ error: "Choose a client." })
    .min(1, "Choose a client.")
    .pipe(zId),
});

/**
 * Anyone may raise a request — that is what the approval step is for. An approver's own
 * opens straight away and the other approvers are emailed that it did; everyone else's
 * waits for Gabriel or Elie. Editing and deleting stay admin-only.
 */
export async function createRequest(user: UserDoc, input: unknown) {
  const body = parse(createInput, input);
  await assertRefs({
    project: body.project,
    client: body.client,
    assignees: body.tasks.flatMap((t) => t.assignees),
  });
  // The project's department manager owns the request, and is who an unassigned task
  // falls to. Who may *hold* a task is not a function of the project, though: raising a
  // request for another department is the normal case — sales asking for platform work —
  // and the person who ends up doing it is frequently not in the project's team.
  //
  // addTask and updateTask dropped this restriction already; keeping it here meant the
  // New request form refused an assignee that adding the identical task a minute later
  // accepted, which is the kind of inconsistency nobody can reason about from the UI.
  const team = await getProjectTeam(body.project);
  const owner = team.lead?.id ?? user.id;

  const { tasks, ...data } = body;
  const number = await nextRequestNumber();
  const approval = approvalOnCreate(user);
  const request = await Request.create({
    ...data,
    owner,
    createdBy: user.id,
    number,
    approval,
  });
  const created = await Task.insertMany(
    tasks.map((t, i) => ({
      ...taskFields(t),
      // Nobody named means the project's lead, so a task is never raised into thin air.
      assignees: t.assignees.length ? t.assignees : team.lead?.id ? [team.lead.id] : [],
      request: request._id,
      order: i,
      createdBy: user.id,
    })),
  );

  const link = `/tasks/${number}`;
  const pending = approval.status === "PENDING";
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: number,
    action: "created",
    summary: `created request #${number} "${request.title}"${pending ? " — waiting for approval" : approval.bypassed ? " — opened without approval" : ""}`,
    link,
  });

  if (pending) {
    // Nobody is given work yet: it goes to whoever can approve it.
    const approvers = await approversFor(user.id);
    for (const a of approvers) {
      await notify({
        user: a._id,
        actor: user.id,
        title: `Approve request #${number}?`,
        body: request.title,
        link,
      });
    }
    await mailRequestRaised({
      request,
      author: user,
      approvers,
      taskCount: created.length,
    });
  } else {
    await notify({
      user: request.owner,
      actor: user.id,
      title: `You own request #${number}`,
      body: request.title,
      link,
    });
    for (const t of created) {
      for (const person of t.assignees ?? []) {
        await notify({
          user: person,
          actor: user.id,
          title: `New task assigned: ${t.title}`,
          body: `#${number} ${request.title}`,
          link,
        });
      }
    }
    // It opened without an approval step, so nothing later will tell the assignees. One
    // email each, however many of the request's tasks landed on them.
    await mailTasksAssigned({
      request,
      author: user,
      tasks: created.flatMap((t) => (t.assignees ?? []).map((person) => ({ task: t, assigneeId: person }))),
    });
    // And the approvers who were skipped are told, because a request that opens without
    // approval is the one somebody else most needs to know opened.
    if (approval.bypassed) {
      const approvers = await approversFor(user.id);
      for (const a of approvers) {
        await notify({
          user: a._id,
          actor: user.id,
          title: `Request #${number} opened without approval`,
          body: request.title,
          link,
        });
      }
      await mailRequestOpened({
        request,
        author: user,
        approvers,
        taskCount: created.length,
      });
    }
  }
  // Task ids come back in the order they were submitted, so the client can attach the
  // files it collected per row — the tasks only exist now.
  return {
    number,
    pending,
    tasks: created.map((t) => ({ id: String(t._id), title: t.title })),
  };
}

// ── Detail ──

export async function getRequest(user: UserDoc, numberParam: string) {
  const found = await findRequest(numberParam);
  const { full } = await requestAccess(user, found);
  const [r, allTasks, comments, allActivity] = await Promise.all([
    Request.findById(found._id)
      .populate({ path: "project", select: "code name color department", populate: { path: "department", select: "name findingLabel" } })
      .populate("client", "name color")
      .populate("owner", USER_FIELDS)
      .populate("createdBy", "name")
      .lean(),
    Task.find({ request: found._id, ...visibleTaskFilter(user) })
      .sort({ order: 1, createdAt: 1 })
      .populate("assignees", "name avatarUrl")
      .populate("department", "name color")
      .lean(),
    Comment.find({ request: found._id })
      .sort({ createdAt: 1 })
      .populate("author", USER_FIELDS)
      .lean(),
    Activity.find({ link: `/tasks/${found.number}` })
      .sort({ createdAt: -1 })
      .limit(25)
      .populate("actor", "name")
      .lean(),
  ]);
  // Assignees without full access only see their own tasks and their own task history.
  const tasks = full
    ? allTasks
    : allTasks.filter((t) => ((t.assignees as unknown[]) ?? []).some((a) => sameId(idOf(a), user.id)));
  const activity = full
    ? allActivity
    : allActivity.filter(
        (a) => a.entity === "Request" || sameId(idOf(a.actor), user.id),
      );
  return {
    request: {
      ...serializeRequest(r!, user),
      partial: !full,
      // Admins and the request's owner (the department manager) may reassign its tasks.
      canAssign: canManageTasks(user) || sameId(idOf(r!.owner), user.id),
      tasks: tasks.map((t) => serializeTask(t, user)),
      comments: comments.map((c) => ({
        id: String(c._id),
        body: c.body,
        createdAt: c.createdAt,
        author: userLite(c.author as Lean),
        // What it is, and who it reached. An internal note carries neither, which is how
        // the screen tells the discussion apart from the correspondence.
        kind: (c.kind as string) ?? "NOTE",
        sentTo: ((c.sentTo as Lean[]) ?? []).map((p) => ({
          name: (p.name as string) ?? "",
          email: (p.email as string) ?? "",
          line: (p.line as string) ?? "TO",
        })),
        attachments: ((c.attachments as Lean[]) ?? []).map((a) => ({
          id: String(a._id),
          filename: a.filename as string,
          size: (a.size as number) ?? 0,
          contentType: (a.contentType as string) ?? "application/octet-stream",
        })),
      })),
    },
    activity: activity.map((a) => ({
      id: String(a._id),
      summary: a.summary,
      createdAt: a.createdAt,
      actor: a.actor ? { name: (a.actor as Lean).name as string } : null,
    })),
  };
}

// ── Update / status / delete ──

export async function updateRequest(
  user: UserDoc,
  numberParam: string,
  input: unknown,
) {
  const r = await findRequest(numberParam);
  if (!canEditRequest(user, r))
    throw forbidden("You cannot edit this request.");
  const body = parse(requestInput, input);
  await assertRefs({ project: body.project, client: body.client });
  // Owner follows the project: moving a request to another project hands it to that manager.
  const team = await getProjectTeam(body.project);
  const owner = team.lead?.id ?? idOf(r.owner);

  const previousOwner = idOf(r.owner);
  r.set({ ...body, owner });
  await r.save();
  const link = `/tasks/${r.number}`;
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: r.number,
    action: "updated",
    summary: `updated request #${r.number}`,
    link,
  });
  if (owner && !sameId(owner, previousOwner)) {
    await notify({
      user: owner,
      actor: user.id,
      title: `You now own request #${r.number}`,
      body: r.title,
      link,
    });
  }
}

export async function setRequestStatus(
  user: UserDoc,
  numberParam: string,
  input: unknown,
) {
  const r = await findRequest(numberParam);
  if (!canEditRequest(user, r))
    throw forbidden("You cannot change this request.");
  const { status } = parse(
    z.object({ status: z.enum(REQUEST_STATUSES) }),
    input,
  );
  if (r.status === status) return;

  const closed = status === "DONE" || status === "CANCELLED";
  const previous =
    REQUEST_STATUS_LABELS[r.status as keyof typeof REQUEST_STATUS_LABELS] ??
    r.status;
  r.status = status;
  r.closedAt = closed ? new Date() : undefined;
  await r.save();
  // Completing a request completes the work in it — the Done report counts tasks, not
  // requests, so leaving them open would both under-report and contradict the request.
  if (status === "DONE") await completeTasksOf(r, user, r.closedAt);
  const link = `/tasks/${r.number}`;
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: r.number,
    action: "status",
    summary: `set request #${r.number} to ${REQUEST_STATUS_LABELS[status]}`,
    link,
  });
  await notify({
    user: r.owner,
    actor: user.id,
    title: `#${r.number} is now ${REQUEST_STATUS_LABELS[status]}`,
    body: r.title,
    link,
  });
  await mailRequestStatusChanged({
    request: r,
    status: REQUEST_STATUS_LABELS[status],
    previous,
    ownerId: r.owner,
    actor: user,
  });
}

export async function deleteRequest(user: UserDoc, numberParam: string) {
  const r = await findRequest(numberParam);
  if (!canEditRequest(user, r))
    throw forbidden("You cannot delete this request.");
  const tasks = await Task.find({ request: r._id })
    .select("_id attachments")
    .lean();
  const taskIds = tasks.map((t) => t._id);
  const link = `/tasks/${r.number}`;
  await dropAttachments(tasks.flatMap((t) => t.attachments ?? []));
  await Promise.all([
    Comment.deleteMany({
      $or: [{ request: r._id }, { task: { $in: taskIds } }],
    }),
    Task.deleteMany({ request: r._id }),
    // A notification is a pointer, not a record. Left behind, it sends whoever clicks it
    // to a request that no longer exists — which is exactly what people saw: a bell full
    // of items that answer "Request not found".
    Notification.deleteMany({ link }),
    // The activity log is the opposite: it is the audit trail, so the entries stay and
    // only lose their link. What happened is still readable; there is just nowhere left
    // to click through to.
    Activity.updateMany({ link }, { $unset: { link: "" } }),
  ]);
  await r.deleteOne();
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: r.number,
    action: "deleted",
    summary: `deleted request #${r.number} "${r.title}"`,
  });
}

// ── Comments ──

const commentInput = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Write a comment first.")
    .max(5000, "Comment is too long."),
  // Who was named with /p and /d. Sent as ids rather than parsed out of the text, so a
  // person whose name appears by coincidence is never mailed.
  mentions: z
    .object({
      users: z.array(zId).max(20).default([]),
      departments: z.array(zId).max(20).default([]),
    })
    .optional()
    .default({ users: [], departments: [] }),
});

export async function addComment(
  user: UserDoc,
  numberParam: string,
  input: unknown,
) {
  const r = await findRequest(numberParam);
  await requestAccess(user, r);
  const { body, mentions } = parse(commentInput, input);

  // A named department means everybody in it. Resolved now rather than at send time, so
  // the comment records who was actually reached.
  const fromDepartments = mentions.departments.length
    ? await User.find({
        active: true,
        department: { $in: mentions.departments },
      }).distinct("_id")
    : [];
  const named = [
    ...new Set([...mentions.users, ...fromDepartments.map(String)]),
  ].filter((id) => id !== user.id);
  const reachable = named.length
    ? (
        await User.find({ _id: { $in: named }, active: true })
          .select("_id")
          .lean()
      ).map((u) => String(u._id))
    : [];

  await Comment.create({
    request: r._id,
    author: user.id,
    body,
    mentions: { users: reachable, departments: mentions.departments },
  });

  const link = `/tasks/${r.number}`;
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: r.number,
    action: "commented",
    summary: `commented on #${r.number}`,
    link,
  });
  await notify({
    user: r.owner,
    actor: user.id,
    title: `${user.name} commented on #${r.number}`,
    body: body.slice(0, 140),
    link,
  });

  if (reachable.length) {
    for (const id of reachable) {
      await notify({
        user: id,
        actor: user.id,
        title: `${user.name} mentioned you on #${r.number}`,
        body: body.slice(0, 140),
        link,
      });
    }
    // The email carries the request's tasks, because being mentioned means you were not
    // following this and would otherwise have to go and find them.
    const tasks = await Task.find({
      request: r._id,
      "approval.status": "APPROVED",
    })
      .sort({ order: 1 })
      .select("title status assignees")
      .populate("assignees", "name")
      .lean();
    await mailMentioned({
      request: r,
      author: user,
      comment: body,
      tasks: tasks.map((t) => ({
        title: t.title,
        status:
          TASK_STATUS_LABELS[t.status as keyof typeof TASK_STATUS_LABELS] ??
          t.status,
        assignee: ((t.assignees as Lean[] | null) ?? []).map((a) => a?.name).filter(Boolean).join(", ") || null,
      })),
      userIds: reachable,
    });
  }
}

// ── Delivered, waiting to be tested ──

/**
 * Everything that has been delivered and not yet signed off, with its tasks.
 *
 * The same shape the task tree returns, so the approval page can draw the rows the tasks
 * page already draws rather than inventing a second way to show a request. Admins only:
 * it is the gate before work counts as finished.
 */
export async function listAwaitingSignOff(user: UserDoc) {
  /**
   * Closed requests, narrowed in code to the ones still waiting to be tested.
   *
   * Asking for the bounded set and deciding here, rather than querying into the nested
   * state: there are never many delivered requests awaiting sign-off, and the condition
   * is then the one you can read in the file.
   */
  const requests = (
    await Request.find({ status: "DONE" })
      .sort({ closedAt: -1 })
      .populate("project", "code name color")
      .populate("client", "name color")
      .populate("owner", "name avatarUrl")
      .lean()
  ).filter(
    (r) => (r.signOff as { status?: string } | undefined)?.status === "PENDING",
  );

  const tasks = await Task.find({
    request: { $in: requests.map((r) => r._id) },
  })
    .sort({ order: 1, createdAt: 1 })
    .select("title status dueDate assignees department request order")
    .populate("assignees", "name avatarUrl")
    .populate("department", "name color")
    .lean();
  const byRequest = new Map<string, Lean[]>();
  for (const t of tasks)
    byRequest.set(String(t.request), [
      ...(byRequest.get(String(t.request)) ?? []),
      t,
    ]);

  return {
    requests: requests.map((r) => ({
      ...serializeRequest(r, user),
      tasks: (byRequest.get(String(r._id)) ?? []).map((t) => ({
        id: String(t._id),
        title: t.title as string,
        status: t.status as string,
        dueDate: (t.dueDate as Date) ?? null,
        assignees: ((t.assignees as Parameters<typeof userLite>[0][]) ?? []).map(userLite).filter(Boolean),
        department: deptLite(t.department),
      })),
    })),
  };
}

/** Tested and accepted. The request is finished for good. */
export async function signOff(user: UserDoc, numberParam: string) {
  const r = await findRequest(numberParam);
  if (!canManageTasks(user))
    throw forbidden("Only an admin can sign off delivered work.");
  const request = await Request.findById(r._id);
  if (!request) throw notFound("Request not found.");
  if (request.signOff?.status !== "PENDING")
    throw badRequest("This request is not waiting to be signed off.");

  request.signOff = {
    status: "APPROVED",
    decidedBy: user._id,
    decidedAt: new Date(),
  } as never;
  await request.save();
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: request.number,
    action: "updated",
    summary: `signed off #${request.number} — tested and accepted`,
    link: `/tasks/${request.number}`,
  });
  return { ok: true };
}

/**
 * Something is wrong with it: back into the work.
 *
 * Called by hand, and by raising a bug against a request that was waiting — finding a
 * bug during testing *is* the rejection, and asking somebody to also press a button
 * afterwards is how a request sits on the approval page with an open bug against it.
 *
 * The tasks that were completed on delivery stay completed. They were done; what is not
 * done is whatever the bug describes, and that is the bug's job to carry.
 */
export async function reopenForFix(
  user: UserDoc,
  requestId: unknown,
  why: string,
) {
  const request = await Request.findById(requestId);
  if (!request || request.signOff?.status !== "PENDING") return false;

  request.signOff = {
    status: "NONE",
    decidedBy: null,
    decidedAt: null,
  } as never;
  request.status = "IN_PROGRESS";
  request.closedAt = undefined;
  // Back into Delivery, not back to the start: the work was accepted and planned, and
  // what is wrong with it is a thing to fix, not a thing to re-agree.
  request.phases.development.status = "PENDING";
  request.phases.development.activated = true;
  await request.save();
  const link = `/tasks/${request.number}`;
  await logActivity({
    actor: user.id,
    entity: "Request",
    entityId: request.number,
    action: "updated",
    summary: `reopened #${request.number} — ${why}`,
    link,
  });
  if (request.owner) {
    await notify({
      user: request.owner,
      actor: user.id,
      title: `#${request.number} reopened`,
      body: why,
      link,
    });
  }
  return true;
}

/** The id behind a request number, for the callers that only need that. */
export async function findRequestByNumber(numberParam: string) {
  const r = await findRequest(numberParam);
  return r._id;
}
