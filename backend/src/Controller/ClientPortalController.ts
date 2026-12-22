// The client portal: everything a client account may reach, and all of it.
//
// confineClients (Middleware/auth) refuses a client account anywhere outside this path,
// so adding a route here is the only way to widen what an outsider can do.
import { Router } from "express";
import * as PortalService from "../Application/Clients/PortalService";
import { me } from "./Middleware/auth";

export const clientPortalController = Router();

clientPortalController.get("/client/requests", async (req, res) => {
  res.json(await PortalService.listMyRequests(me(req)));
});

clientPortalController.post("/client/requests", async (req, res) => {
  res.status(201).json(await PortalService.createRequest(me(req), req.body));
});

clientPortalController.post("/client/requests/:number/follow-up", async (req, res) => {
  res.status(201).json(await PortalService.sendFollowUp(me(req), String(req.params.number), req.body));
});
