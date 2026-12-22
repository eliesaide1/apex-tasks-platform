// The client portal: everything a client account may reach, and all of it.
//
// confineClients (Middleware/auth) refuses a client account anywhere outside this path,
// so adding a route here is the only way to widen what an outsider can do.
import { Router } from "express";
import * as PortalService from "../Application/Clients/PortalService";
import * as MessageAttachments from "../Application/Clients/MessageAttachmentService";
import * as RequestAttachments from "../Application/Tasks/BugAttachmentService";
import { me } from "./Middleware/auth";

export const clientPortalController = Router();

clientPortalController.get("/client/requests", async (req, res) => {
  res.json(await PortalService.listMyRequests(me(req)));
});

// The thread and the files are fetched when a request is opened, not with the list: a
// client with years of correspondence should not download all of it to see their stages.
clientPortalController.get("/client/requests/:number/thread", async (req, res) => {
  res.json(await PortalService.thread(me(req), String(req.params.number), req.query as Record<string, string>));
});

clientPortalController.get("/client/requests/:number/files", async (req, res) => {
  res.json(await PortalService.files(me(req), String(req.params.number)));
});

clientPortalController.post("/client/requests", async (req, res) => {
  res.status(201).json(await PortalService.createRequest(me(req), req.body));
});

// Shown before the message is written, so nobody sends to a list they cannot see.
clientPortalController.get("/client/requests/:number/recipients", async (req, res) => {
  res.json(await PortalService.followUpRecipients(me(req), String(req.params.number)));
});

clientPortalController.post("/client/requests/:number/follow-up", async (req, res) => {
  res.status(201).json(await PortalService.sendFollowUp(me(req), String(req.params.number), req.body));
});

// The same files, reached from inside the portal: a client account is refused anything
// outside /client/*, so these have to live here rather than being shared by URL.
clientPortalController.post("/client/messages/:id/attachments/presign", async (req, res) => {
  res.json(await MessageAttachments.presign(me(req), String(req.params.id), req.body));
});

clientPortalController.post("/client/messages/:id/attachments", async (req, res) => {
  res.status(201).json(await MessageAttachments.confirm(me(req), String(req.params.id), req.body));
});

clientPortalController.get("/client/messages/:id/attachments/:fileId", async (req, res) => {
  res.redirect(await MessageAttachments.downloadUrl(me(req), String(req.params.id), String(req.params.fileId)));
});

// What a request arrived with. A client attaches to their own when raising one, and can
// open anything already on it.
clientPortalController.post("/client/requests/:number/attachments/presign", async (req, res) => {
  res.json(await RequestAttachments.presignRequest(me(req), String(req.params.number), req.body));
});

clientPortalController.post("/client/requests/:number/attachments", async (req, res) => {
  res.status(201).json(await RequestAttachments.confirmRequest(me(req), String(req.params.number), req.body));
});

clientPortalController.get("/client/requests/:number/attachments/:fileId", async (req, res) => {
  res.redirect(await RequestAttachments.requestFileUrl(me(req), String(req.params.number), String(req.params.fileId)));
});
