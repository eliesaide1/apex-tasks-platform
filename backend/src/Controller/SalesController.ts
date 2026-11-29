// The sales pipeline. Open to everyone signed in; the service decides what each person
// sees — the whole board for the admins, their own prospects for everybody else.
import { Router } from "express";
import * as LeadService from "../Application/Sales/LeadService";
import { me } from "./Middleware/auth";

export const salesController = Router();

type Query = Record<string, string | undefined>;

salesController.get("/leads", async (req, res) => {
  res.json(await LeadService.listLeads(me(req), req.query as Query));
});

salesController.post("/leads", async (req, res) => {
  res.status(201).json(await LeadService.createLead(me(req), req.body));
});

salesController.patch("/leads/:id", async (req, res) => {
  res.json(await LeadService.updateLead(me(req), String(req.params.id), req.body));
});

// The tick: one click moves a prospect along the pipeline.
salesController.post("/leads/:id/stage", async (req, res) => {
  res.json(await LeadService.setLeadStage(me(req), String(req.params.id), req.body));
});

salesController.delete("/leads/:id", async (req, res) => {
  await LeadService.deleteLead(me(req), String(req.params.id));
  res.json({ ok: true });
});
