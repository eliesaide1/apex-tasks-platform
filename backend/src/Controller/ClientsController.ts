// Clients. Managing them is admin-only; the names themselves travel with /lookups, which
// everybody may read, because a request is unreadable without saying whose it is.
import { Router } from "express";
import * as ClientService from "../Application/Clients/ClientService";
import { me, requireAdmin } from "./Middleware/auth";

export const clientsController = Router();

clientsController.use("/clients", requireAdmin);

clientsController.get("/clients", async (_req, res) => {
  res.json(await ClientService.listClients());
});

clientsController.post("/clients", async (req, res) => {
  res.status(201).json(await ClientService.createClient(me(req), req.body));
});

clientsController.patch("/clients/:id", async (req, res) => {
  await ClientService.updateClient(me(req), String(req.params.id), req.body);
  res.json({ ok: true });
});

clientsController.delete("/clients/:id", async (req, res) => {
  await ClientService.deleteClient(me(req), String(req.params.id));
  res.json({ ok: true });
});
