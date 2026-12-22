// Portal settings. Reading and changing are both admin-only — the CEO and the CTO.
import { Router } from "express";
import * as SettingsService from "../Application/Core/SettingsService";
import { me, requireAdmin } from "./Middleware/auth";

export const settingsController = Router();

settingsController.use("/admin/settings", requireAdmin);

settingsController.get("/admin/settings", async (_req, res) => {
  res.json(await SettingsService.getSettings());
});

settingsController.patch("/admin/settings", async (req, res) => {
  res.json(await SettingsService.updateSettings(me(req), req.body));
});
