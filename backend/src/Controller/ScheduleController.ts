// Schedule: week view, team availability, meetings (RSVP), .ics export.
import { Router } from "express";
import * as ScheduleService from "../Application/Schedule/ScheduleService";
import * as MeetingService from "../Application/Schedule/MeetingService";
import * as AvailabilityService from "../Application/Schedule/AvailabilityService";
import * as ShiftService from "../Application/Schedule/ShiftService";
import * as CalendarExportService from "../Application/Schedule/CalendarExportService";
import { me, requireAdmin, requireStaff } from "./Middleware/auth";
import { XLSX_CONTENT_TYPE } from "../Application/Shared/xlsx";

export const scheduleController = Router();

const queryString = (v: unknown) => (typeof v === "string" ? v : undefined);

/** GET /api/schedule?week=YYYY-MM-DD&tz=Area/City */
scheduleController.get("/schedule", async (req, res) => {
  res.json(await ScheduleService.getWeek(me(req), { week: queryString(req.query.week), tz: queryString(req.query.tz) }));
});

// ── Punching in and out ──
//
// Staff only: a client has no shift to be on. Everything is scoped to the caller — there
// is no endpoint here for clocking somebody else in.

scheduleController.get("/shifts/me", requireStaff, async (req, res) => {
  res.json(await ShiftService.myShifts(me(req), queryString(req.query.week)));
});

scheduleController.post("/shifts/check-in", requireStaff, async (req, res) => {
  res.status(201).json(await ShiftService.checkIn(me(req)));
});

scheduleController.post("/shifts/check-out", requireStaff, async (req, res) => {
  res.json(await ShiftService.checkOut(me(req)));
});

scheduleController.patch("/shifts/:id", requireStaff, async (req, res) => {
  res.json(await ShiftService.correctShift(me(req), String(req.params.id), req.body));
});

// Who was in and when, day by day. Admins only — it is the whole company's attendance,
// and everybody else already has their own week in the top bar.
scheduleController.get("/shifts/report", requireAdmin, async (req, res) => {
  res.json(await ShiftService.attendance(me(req), req.query as Record<string, string>));
});

// The same report as a spreadsheet. A plain GET so it can be an ordinary download link —
// the session cookie is all it needs, and a fetch would only have to rebuild the file in
// the browser to hand it back again.
scheduleController.get("/shifts/report.xlsx", requireAdmin, async (req, res) => {
  const { workbook, filename } = await ShiftService.attendanceWorkbook(me(req), req.query as Record<string, string>);
  res.setHeader("Content-Type", XLSX_CONTENT_TYPE);
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Content-Length", String(workbook.length));
  res.end(workbook);
});

// ── Meetings ──

scheduleController.get("/meetings/:id", requireStaff, async (req, res) => {
  res.json(await MeetingService.getMeeting(me(req), String(req.params.id)));
});

scheduleController.get("/meetings-form-options", requireStaff, async (_req, res) => {
  res.json(await MeetingService.formOptions());
});

scheduleController.post("/meetings", requireStaff, async (req, res) => {
  res.status(201).json(await MeetingService.createMeeting(me(req), req.body));
});

scheduleController.put("/meetings/:id", requireStaff, async (req, res) => {
  res.json(await MeetingService.updateMeeting(me(req), String(req.params.id), req.body));
});

scheduleController.delete("/meetings/:id", requireStaff, async (req, res) => {
  await MeetingService.deleteMeeting(me(req), String(req.params.id));
  res.json({ ok: true });
});

scheduleController.post("/meetings/:id/rsvp", async (req, res) => {
  res.json(await MeetingService.rsvp(me(req), String(req.params.id), req.body));
});

// ── Availability ──

scheduleController.get("/availability/:userId", async (req, res) => {
  res.json(await AvailabilityService.getAvailability(me(req), String(req.params.userId)));
});

scheduleController.put("/availability/:userId", async (req, res) => {
  res.json(await AvailabilityService.replaceAvailability(me(req), String(req.params.userId), req.body));
});

// ── Calendar export ──

scheduleController.get("/schedule/ics", async (req, res) => {
  const { filename, body } = await CalendarExportService.exportMeetings(me(req));
  res
    .set({
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    })
    .send(body);
});
