import type { Types } from "mongoose";
import { Activity, Announcement, Client, Comment, Counter, Notification, Project, Request, Task } from "../../Model";
import type { People } from "./people";

const DAY = 86_400_000;

// Dates relative to the current week so the sample data always looks "live".
function weekStart(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * DAY);
}

export async function seedWork(p: People) {
  const monday = weekStart();
  const nextMonday = new Date(monday.getTime() + 7 * DAY);
  const day = (n: number) => new Date(monday.getTime() + n * DAY); // 0 = Monday
  const ago = (days: number) => new Date(Date.now() - days * DAY);

  // Who the work is for. Two real clients, and two for our own work: a bug in the portal
  // and a product built before anyone has bought it both need somewhere to go, and
  // "no client" is a worse answer than naming ourselves.
  const [guru, via, aptBugs, aptProducts] = await Client.insertMany([
    { name: "Guru", color: "#00b3a4", description: "Client platforms and workflow systems." },
    { name: "VIA Barber House", color: "#f5bd1f", description: "Booking, content and campaign work." },
    { name: "APTasksBugs", color: "#dc2626", description: "Bugs and local fixes in Apex's own systems." },
    { name: "APTasksProducts", color: "#7c3aed", description: "Apex products built without a client behind them yet." },
  ]);

  const [plat, data, mkt, sal, ops] = await Project.insertMany([
    { code: "PLAT", name: "Platform & Delivery", color: "#00b3a4", department: p.depts.technology._id, description: "Client platforms and workflow systems: build, infrastructure, releases and this portal." },
    { code: "AID", name: "AI & Data", color: "#0891b2", department: p.depts.technology._id, description: "Data pipelines, reporting and AI integration work." },
    { code: "MKT", name: "Marketing & Content", color: "#7c3aed", department: p.depts.marketing._id, description: "Positioning, campaigns, content production and the monthly report." },
    { code: "SAL", name: "Sales & Partnerships", color: "#f5bd1f", department: p.depts.sales._id, description: "Pipeline, proposals, partnerships and client onboarding." },
    { code: "OPS", name: "Internal Operations", color: "#0b1e2c", department: p.depts.executive._id, description: "How Apex runs itself: priorities, tooling, follow-ups and meeting actions." },
  ]);

  type Id = Types.ObjectId;
  type T = { title: string; kind: string; assignee: Id; status?: string; estimateMins?: number; dueDate?: Date; plannedWeek?: Date; blocker?: string };
  type R = {
    project: Id;
    client: Id;
    title: string;
    description?: string;
    type: string;
    priority: string;
    status: string;
    owner: Id;
    createdBy: Id;
    dueDate?: Date;
    createdAt: Date;
    tasks: T[];
    /** Leave it waiting for approval instead of opening it. One request below uses this. */
    pending?: boolean;
  };

  const requests: R[] = [
    {
      project: plat!._id,
      client: guru!._id,
      title: "Client workflow portal — first release",
      description: "Replace the client's spreadsheet hand-offs with the workflow portal: request intake, approval and a delivery view.",
      type: "FEATURE",
      priority: "HIGH",
      status: "IN_PROGRESS",
      owner: p.elie._id,
      createdBy: p.gabriel._id,
      dueDate: day(11),
      createdAt: ago(6),
      tasks: [
        { title: "Analysis: map the client's current hand-offs and where they break", kind: "Analysis", assignee: p.elie._id, status: "DONE", estimateMins: 120, plannedWeek: monday },
        { title: "Build request intake and the approval gate", kind: "Development", assignee: p.elie._id, status: "IN_PROGRESS", estimateMins: 360, dueDate: day(4), plannedWeek: monday },
        { title: "Review the release notes before they go to the client", kind: "Review", assignee: p.theresa._id, estimateMins: 60, dueDate: day(9), plannedWeek: nextMonday },
      ],
    },
    {
      project: plat!._id,
      client: guru!._id,
      title: "Frontend performance and reliability audit",
      type: "TASK",
      priority: "MEDIUM",
      status: "OPEN",
      owner: p.elie._id,
      createdBy: p.elie._id,
      dueDate: day(12),
      createdAt: ago(3),
      tasks: [
        { title: "Measure Core Web Vitals on the dashboard, list and detail screens", kind: "Analysis", assignee: p.elie._id, estimateMins: 90, dueDate: day(5), plannedWeek: monday },
        { title: "Compress the asset bundle and lazy-load the heavy screens", kind: "Development", assignee: p.elie._id, estimateMins: 180, plannedWeek: nextMonday },
      ],
    },
    {
      project: plat!._id,
      client: guru!._id,
      title: "Redesign the client onboarding flow",
      description: "Needs a decision on which fields sales must capture before delivery picks a new client up.",
      type: "FEATURE",
      priority: "MEDIUM",
      status: "WAITING_INFO",
      owner: p.elie._id,
      createdBy: p.gabriel._id,
      createdAt: ago(12),
      tasks: [
        { title: "Collect the onboarding fields sales actually needs", kind: "Analysis", assignee: p.robert._id, status: "BLOCKED", blocker: "Waiting for the decision at Monday's team meeting", plannedWeek: monday },
      ],
    },
    {
      project: data!._id,
      client: via!._id,
      title: "Client reporting pipeline",
      description: "One nightly pipeline feeding the client's operational reports, replacing four hand-built exports.",
      type: "FEATURE",
      priority: "HIGH",
      status: "WAITING_PREREQ",
      owner: p.elie._id,
      createdBy: p.gabriel._id,
      dueDate: day(18),
      createdAt: ago(25),
      tasks: [
        { title: "Agree the report definitions and which numbers are authoritative", kind: "Analysis", assignee: p.gabriel._id, status: "IN_PROGRESS", estimateMins: 180, dueDate: day(5), plannedWeek: monday },
        { title: "Build the nightly pipeline and backfill a month", kind: "Development", assignee: p.elie._id, estimateMins: 480, plannedWeek: nextMonday, blocker: "Needs the report definitions signed off first" },
      ],
    },
    {
      project: mkt!._id,
      client: via!._id,
      title: "Case-study campaign",
      type: "CONTENT",
      priority: "HIGH",
      status: "IN_PROGRESS",
      owner: p.theresa._id,
      createdBy: p.gabriel._id,
      dueDate: day(2),
      createdAt: ago(8),
      tasks: [
        { title: "Draft the posting calendar for the campaign", kind: "Marketing", assignee: p.theresa._id, status: "DONE", estimateMins: 180, plannedWeek: monday },
        { title: "Write the first case study and its LinkedIn cut-down", kind: "Content", assignee: p.theresa._id, status: "IN_PROGRESS", estimateMins: 480, dueDate: day(3), plannedWeek: monday },
        { title: "Approve the claims in the case study", kind: "Review", assignee: p.gabriel._id, estimateMins: 30, dueDate: day(5), plannedWeek: monday },
      ],
    },
    {
      project: mkt!._id,
      client: via!._id,
      title: "Monthly marketing report",
      type: "CONTENT",
      priority: "MEDIUM",
      status: "OPEN",
      owner: p.theresa._id,
      createdBy: p.gabriel._id,
      dueDate: day(4),
      createdAt: ago(2),
      tasks: [{ title: "Compile reach, leads and conversion figures", kind: "Marketing", assignee: p.theresa._id, estimateMins: 240, dueDate: day(4), plannedWeek: monday }],
    },
    {
      project: sal!._id,
      client: guru!._id,
      title: "Q4 pipeline follow-up",
      description: "Work the open proposals to a decision rather than letting them age quietly.",
      type: "TASK",
      priority: "HIGH",
      status: "IN_PROGRESS",
      owner: p.robert._id,
      createdBy: p.gabriel._id,
      createdAt: ago(5),
      dueDate: day(6),
      tasks: [
        { title: "Follow up the proposals sent more than two weeks ago", kind: "Sales", assignee: p.robert._id, status: "IN_PROGRESS", estimateMins: 180, dueDate: day(1), plannedWeek: monday },
        { title: "Prepare the scoping call deck for the two warm leads", kind: "Sales", assignee: p.robert._id, estimateMins: 240, dueDate: day(6), plannedWeek: monday },
      ],
    },
    {
      // Deliberately left waiting, so the approval gate is visible on a fresh seed:
      // this one sits in Gabriel's queue and counts towards nobody's week until he
      // accepts it. Drop `pending` to have it open like the rest.
      project: plat!._id,
      client: guru!._id,
      pending: true,
      title: "Single sign-on for the client portal",
      description: "Raised by marketing for the technology team — the normal cross-team case, and it waits for approval before it becomes anybody's work.",
      type: "FEATURE",
      priority: "MEDIUM",
      status: "OPEN",
      owner: p.elie._id,
      createdBy: p.theresa._id,
      createdAt: ago(1),
      tasks: [{ title: "Scope the identity provider options and the migration path", kind: "Analysis", assignee: p.elie._id, estimateMins: 240, plannedWeek: nextMonday }],
    },
    {
      project: ops!._id,
      client: aptProducts!._id,
      title: "Finish rolling the team onto Apex Tasks",
      description: "Everyone signed in, availability filled in, and the week's work actually on the board rather than in a chat thread.",
      type: "TASK",
      priority: "MEDIUM",
      status: "OPEN",
      owner: p.gabriel._id,
      createdBy: p.gabriel._id,
      dueDate: day(5),
      createdAt: ago(1),
      tasks: [
        { title: "Check everyone's availability windows are right", kind: "General", assignee: p.robert._id, estimateMins: 30, dueDate: day(4), plannedWeek: monday },
        { title: "Confirm the Monday 10:00 team meeting slot works for everyone", kind: "General", assignee: p.theresa._id, estimateMins: 5, dueDate: day(4), plannedWeek: monday },
      ],
    },
  ];

  let number = 0;
  let firstId: Types.ObjectId | null = null;
  for (const r of requests) {
    const { tasks, pending, ...data } = r;
    number += 1;
    const created = await Request.create({
      ...data,
      number,
      approval: pending ? { status: "PENDING", auto: false, bypassed: false } : { status: "APPROVED", auto: true, bypassed: false },
    });
    firstId ??= created._id;
    await Task.insertMany(
      tasks.map(({ assignee, ...task }, i) => ({
        ...task,
        // The sample data names one person per task; the field is a list now.
        assignees: assignee ? [assignee] : [],
        request: created._id,
        order: i,
        createdBy: r.createdBy,
        completedAt: task.status === "DONE" ? ago(1) : null,
      })),
    );
    await Activity.create({
      actor: r.createdBy,
      entity: "Request",
      entityId: String(number),
      action: "created",
      summary: `created request #${number} "${created.title}"`,
      link: `/tasks/${number}`,
      createdAt: r.createdAt,
    });
  }
  await Counter.findOneAndUpdate({ _id: "request" }, { seq: number }, { upsert: true });

  await Comment.insertMany([
    { request: firstId, author: p.gabriel._id, body: "This is the one the client is judging us on — intake and approval first, the delivery view can follow.", createdAt: ago(5) },
    { request: firstId, author: p.elie._id, body: "Intake is done. Approval gate next, then I'll put a build in front of you.", createdAt: ago(1) },
  ]);

  await Announcement.insertMany([
    {
      title: "Welcome to Apex Tasks",
      body: "Requests, tasks, the schedule and the org chart now live here. Please change your password on first sign-in, check your availability on the Schedule page, and keep your tasks up to date before each meeting — the weekly review is read straight off the board.",
      pinned: true,
      author: p.gabriel._id,
    },
    {
      title: "How a request becomes work",
      body: "Anyone can raise a request; it is not work until it is approved. Mine open straight away, Elie's need me, and everyone else's need either of us. Tasks raised for another person wait for my approval too — until then the person it is for is not told, so nothing lands on anybody by surprise.",
      author: p.gabriel._id,
    },
  ]);

  await Notification.insertMany([
    { user: p.elie._id, title: "Gabriel commented on #1", body: "This is the one the client is judging us on…", link: "/tasks/1" },
    { user: p.robert._id, title: "Please confirm the Monday 10:00 team meeting", link: "/schedule?tab=meetings" },
  ]);
}
