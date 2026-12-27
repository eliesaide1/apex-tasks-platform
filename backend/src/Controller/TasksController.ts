// Requests (#number) with their tasks and comments, My week, and projects.
import { Router } from "express";
import * as RequestService from "../Application/Tasks/RequestService";
import * as TaskService from "../Application/Tasks/TaskService";
import * as MyWeekService from "../Application/Tasks/MyWeekService";
import * as ProjectService from "../Application/Tasks/ProjectService";
import * as AttachmentService from "../Application/Tasks/AttachmentService";
import * as PhaseService from "../Application/Tasks/PhaseService";
import * as ApprovalService from "../Application/Tasks/ApprovalService";
import * as BugService from "../Application/Tasks/BugService";
import * as BugAttachments from "../Application/Tasks/BugAttachmentService";
import * as PortalService from "../Application/Clients/PortalService";
import * as MessageAttachments from "../Application/Clients/MessageAttachmentService";
import { getProjectTeam } from "../Application/Tasks/ProjectTeam";
import { me, requireAdmin } from "./Middleware/auth";

export const tasksController = Router();

type Query = Record<string, string | undefined>;

// ── Requests ──

tasksController.get("/tasks", async (req, res) => {
  res.json(await RequestService.listTree(me(req), req.query as Query));
});

tasksController.post("/tasks", async (req, res) => {
  res.status(201).json(await RequestService.createRequest(me(req), req.body));
});

tasksController.get("/tasks/:number", async (req, res) => {
  res.json(await RequestService.getRequest(me(req), String(req.params.number)));
});

tasksController.patch("/tasks/:number", async (req, res) => {
  await RequestService.updateRequest(me(req), String(req.params.number), req.body);
  res.json({ ok: true });
});

tasksController.post("/tasks/:number/status", async (req, res) => {
  await RequestService.setRequestStatus(me(req), String(req.params.number), req.body);
  res.json({ ok: true });
});

tasksController.delete("/tasks/:number", async (req, res) => {
  await RequestService.deleteRequest(me(req), String(req.params.number));
  res.json({ ok: true });
});

// ── Approval of new requests ──

tasksController.get("/approvals", async (req, res) => {
  res.json(await ApprovalService.listPending(me(req)));
});

tasksController.post("/tasks/:number/approve", async (req, res) => {
  res.json(await ApprovalService.approve(me(req), String(req.params.number)));
});

tasksController.post("/tasks/:number/reject", async (req, res) => {
  res.json(await ApprovalService.reject(me(req), String(req.params.number), req.body));
});

// ── The three-phase workflow on a request ──

tasksController.post("/tasks/:number/phases/:phase/activate", async (req, res) => {
  res.json(await PhaseService.activate(me(req), String(req.params.number), req.params.phase as PhaseService.PhaseName));
});

tasksController.patch("/tasks/:number/phases/:phase", async (req, res) => {
  res.json(await PhaseService.update(me(req), String(req.params.number), req.params.phase as PhaseService.PhaseName, req.body));
});

tasksController.post("/tasks/:number/phases/:phase/:action", async (req, res) => {
  res.json(await PhaseService.act(me(req), String(req.params.number), req.params.phase as PhaseService.PhaseName, String(req.params.action)));
});

// Answering the client, kept on the request. Open to anyone who can see the request,
// which includes everybody holding a task on it — they are the ones with the answer.
tasksController.post("/tasks/:number/reply-client", async (req, res) => {
  res.status(201).json(await PortalService.replyToClient(me(req), String(req.params.number), req.body));
});

// Delivered work waiting to be tested. Admins only — it is the gate before something
// counts as finished.
// Named for what it holds rather than for "approval", which this app already uses for
// the gate in front of a new request. Two different questions, two different queues.
tasksController.get("/delivered", requireAdmin, async (req, res) => {
  res.json(await RequestService.listAwaitingSignOff(me(req)));
});

tasksController.post("/tasks/:number/sign-off", requireAdmin, async (req, res) => {
  res.json(await RequestService.signOff(me(req), String(req.params.number)));
});

tasksController.post("/tasks/:number/reopen", requireAdmin, async (req, res) => {
  const found = await RequestService.findRequestByNumber(String(req.params.number));
  res.json({ ok: await RequestService.reopenForFix(me(req), found, "sent back after testing") });
});

// ── Bugs found against a request ──
//
// Raising and editing are open to anybody who can see the request: the person who finds
// a bug is the person testing, and a register only an admin can write in is a register
// kept somewhere else.
tasksController.get("/tasks/:number/bugs", async (req, res) => {
  res.json(await BugService.listBugs(me(req), String(req.params.number), req.query as Record<string, string>));
});

tasksController.post("/tasks/:number/bugs", async (req, res) => {
  res.status(201).json(await BugService.createBug(me(req), String(req.params.number), req.body));
});

tasksController.patch("/bugs/:id", async (req, res) => {
  await BugService.updateBug(me(req), String(req.params.id), req.body);
  res.json({ ok: true });
});

tasksController.delete("/bugs/:id", async (req, res) => {
  await BugService.deleteBug(me(req), String(req.params.id));
  res.json({ ok: true });
});

// Files on a bug — usually the screenshot of what it said.
tasksController.post("/bugs/:id/attachments/presign", async (req, res) => {
  res.json(await BugAttachments.presignBug(me(req), String(req.params.id), req.body));
});
tasksController.post("/bugs/:id/attachments", async (req, res) => {
  res.status(201).json(await BugAttachments.confirmBug(me(req), String(req.params.id), req.body));
});
tasksController.get("/bugs/:id/attachments/:fileId", async (req, res) => {
  res.redirect(await BugAttachments.bugFileUrl(me(req), String(req.params.id), String(req.params.fileId)));
});
tasksController.delete("/bugs/:id/attachments/:fileId", async (req, res) => {
  await BugAttachments.removeBugFile(me(req), String(req.params.id), String(req.params.fileId));
  res.json({ ok: true });
});

// Files on the request itself — what it arrived with.
tasksController.post("/tasks/:number/attachments/presign", async (req, res) => {
  res.json(await BugAttachments.presignRequest(me(req), String(req.params.number), req.body));
});
tasksController.post("/tasks/:number/attachments", async (req, res) => {
  res.status(201).json(await BugAttachments.confirmRequest(me(req), String(req.params.number), req.body));
});
tasksController.get("/tasks/:number/attachments/:fileId", async (req, res) => {
  res.redirect(await BugAttachments.requestFileUrl(me(req), String(req.params.number), String(req.params.fileId)));
});
tasksController.delete("/tasks/:number/attachments/:fileId", async (req, res) => {
  await BugAttachments.removeRequestFile(me(req), String(req.params.number), String(req.params.fileId));
  res.json({ ok: true });
});

tasksController.get("/tasks/:number/thread", async (req, res) => {
  res.json(await PortalService.thread(me(req), String(req.params.number), req.query as Record<string, string>));
});

tasksController.get("/tasks/:number/files", async (req, res) => {
  res.json(await PortalService.files(me(req), String(req.params.number)));
});

// Files on a message in the correspondence. Readable by anyone who can open the request,
// which is what keeping the conversation on the request was for.
tasksController.post("/messages/:id/attachments/presign", async (req, res) => {
  res.json(await MessageAttachments.presign(me(req), String(req.params.id), req.body));
});

tasksController.post("/messages/:id/attachments", async (req, res) => {
  res.status(201).json(await MessageAttachments.confirm(me(req), String(req.params.id), req.body));
});

tasksController.get("/messages/:id/attachments/:fileId", async (req, res) => {
  res.redirect(await MessageAttachments.downloadUrl(me(req), String(req.params.id), String(req.params.fileId)));
});

tasksController.delete("/messages/:id/attachments/:fileId", async (req, res) => {
  await MessageAttachments.remove(me(req), String(req.params.id), String(req.params.fileId));
  res.json({ ok: true });
});

tasksController.post("/tasks/:number/comments", async (req, res) => {
  await RequestService.addComment(me(req), String(req.params.number), req.body);
  res.status(201).json({ ok: true });
});

// ── Tasks inside a request ──

tasksController.post("/tasks/:number/tasks", async (req, res) => {
  res.status(201).json(await TaskService.addTask(me(req), String(req.params.number), req.body));
});

tasksController.patch("/task-items/:id", async (req, res) => {
  await TaskService.updateTask(me(req), String(req.params.id), req.body);
  res.json({ ok: true });
});

// A task raised for someone else is not posted until it is approved.
tasksController.post("/task-items/:id/approve", async (req, res) => {
  res.json(await TaskService.approveTask(me(req), String(req.params.id)));
});

tasksController.post("/task-items/:id/reject", async (req, res) => {
  res.json(await TaskService.rejectTask(me(req), String(req.params.id), req.body));
});

// ── Attachments on a task ──
// The browser uploads straight to object storage, so the file never passes through here:
// ask for a presigned PUT, upload, then confirm.

tasksController.post("/task-items/:id/attachments/presign", async (req, res) => {
  res.json(await AttachmentService.presign(me(req), String(req.params.id), req.body));
});

tasksController.post("/task-items/:id/attachments", async (req, res) => {
  res.status(201).json(await AttachmentService.confirm(me(req), String(req.params.id), req.body));
});

// Redirects to a short-lived storage URL; the storage key is never sent to the client.
tasksController.get("/task-items/:id/attachments/:fileId", async (req, res) => {
  const url = await AttachmentService.downloadUrl(me(req), String(req.params.id), String(req.params.fileId));
  res.redirect(302, url);
});

tasksController.delete("/task-items/:id/attachments/:fileId", async (req, res) => {
  await AttachmentService.remove(me(req), String(req.params.id), String(req.params.fileId));
  res.json({ ok: true });
});

// Hand a task to someone on the project's team (admins and the request's owner).
tasksController.post("/task-items/:id/assign", async (req, res) => {
  res.json(await TaskService.assignTask(me(req), String(req.params.id), req.body));
});

tasksController.post("/task-items/:id/status", async (req, res) => {
  await TaskService.setTaskStatus(me(req), String(req.params.id), req.body);
  res.json({ ok: true });
});

tasksController.delete("/task-items/:id", async (req, res) => {
  await TaskService.deleteTask(me(req), String(req.params.id));
  res.json({ ok: true });
});

// ── My week ──

tasksController.get("/my-week", async (req, res) => {
  res.json(await MyWeekService.getMyWeek(me(req), req.query as Query));
});

// ── Projects (admins only) ──

// The project's manager (owner of its requests) and the people its tasks may go to.
tasksController.get("/projects/:id/team", async (req, res) => {
  res.json(await getProjectTeam(String(req.params.id)));
});

tasksController.get("/projects", requireAdmin, async (_req, res) => {
  res.json(await ProjectService.listProjects());
});

tasksController.post("/projects", requireAdmin, async (req, res) => {
  res.status(201).json(await ProjectService.createProject(me(req), req.body));
});

tasksController.patch("/projects/:id", requireAdmin, async (req, res) => {
  await ProjectService.updateProject(me(req), String(req.params.id), req.body);
  res.json({ ok: true });
});

tasksController.delete("/projects/:id", requireAdmin, async (req, res) => {
  await ProjectService.deleteProject(me(req), String(req.params.id));
  res.json({ ok: true });
});
