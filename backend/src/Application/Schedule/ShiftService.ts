// Punching in and out, and the hours that come out of it.
//
// A shift ends when the person checks out, or when the site goes quiet. While it is open
// their page says "still here" every half minute; silence for longer than the grace
// window means they are gone, and the shift is closed at the last of those beats — the
// moment they actually went quiet, not the moment the server noticed. That one rule
// covers a closed tab, a shut laptop, a flat battery and a dead connection alike, because
// all four produce the same thing: no more beats.
//
// The grace window is three minutes rather than seconds, and the reason is this platform
// itself: a deploy takes the API down for a minute or two, and a shorter window would
// check out the entire company every time one went out.
//
// Two things the beat cannot see, so they are handled separately. A tab left open on a
// machine nobody is at keeps beating — the fourteen-hour backstop closes that, at the end
// of the day's declared working hours. And a shift closed by either rule is marked as
// such, so a time nobody punched never passes for one somebody did.
import { z } from "zod";
import { Availability, Shift, STAFF, User, type UserDoc } from "../../Model";
import { badRequest, notFound } from "../Common/errors";
import { parse } from "../Common/validation";
import { isId } from "../../Infrastructure/Database/database";
import { canSeeAllTasks } from "../Common/permissions";
import { utcToZoned, zonedToUtc } from "../Shared/time";
import { buildWorkbook } from "../Shared/xlsx";

/**
 * How long the site may be silent before the person counts as gone.
 *
 * Three missed beats. Long enough to survive a browser restart, a lift, a tunnel and a
 * deploy of this platform; short enough that a closed laptop is a check out within
 * minutes. It only decides how long we wait before believing the silence — the time
 * recorded is the last beat either way.
 */
const GRACE_MINUTES = 3;

/** Past this, a tab is still beating but nobody is at it. */
const ABANDONED_AFTER_HOURS = 14;
/** What an unclocked day is worth when there are no declared hours to go by. */
const ASSUMED_DAY_HOURS = 8;

const HOUR = 60 * 60 * 1000;

export type EndedBy = "THEM" | "DISCONNECT" | "SYSTEM";

type ShiftRow = { id: string; startedAt: Date; endedAt: Date | null; endedBy: EndedBy | null; endedAutomatically: boolean };

const row = (s: {
  _id: unknown;
  startedAt: Date;
  endedAt?: Date | null;
  endedBy?: string | null;
  endedAutomatically?: boolean;
}): ShiftRow => ({
  id: String(s._id),
  startedAt: s.startedAt,
  endedAt: s.endedAt ?? null,
  endedBy: (s.endedBy as EndedBy | null) ?? null,
  endedAutomatically: !!s.endedAutomatically,
});

/** Local midnight, as the instant it actually happened. */
const startOfLocalDay = (instant: Date, zone: string) => {
  const p = utcToZoned(instant, zone);
  return zonedToUtc(p.year, p.month, p.day, 0, zone);
};

/**
 * Where a forgotten shift most likely ended.
 *
 * The end of that weekday's declared working hours, if the person has declared any — which
 * is a far better guess than any constant, and it is already on the platform. Failing
 * that, a normal day's length. Never before it started and never in the future: an
 * estimate that runs past now would be claiming time that has not happened.
 */
async function likelyEnd(userId: string, startedAt: Date, zone: string, now: Date) {
  const local = utcToZoned(startedAt, zone);
  const windows = await Availability.find({ user: userId, dayOfWeek: local.dayOfWeek, kind: { $in: ["WORK", "AVAILABLE"] } })
    .select("endMinute")
    .lean();
  const declaredEnd = windows.reduce((latest, w) => Math.max(latest, w.endMinute ?? 0), 0);
  const guess = declaredEnd > local.minute
    ? zonedToUtc(local.year, local.month, local.day, declaredEnd, zone)
    : new Date(startedAt.getTime() + ASSUMED_DAY_HOURS * HOUR);
  return new Date(Math.min(Math.max(guess.getTime(), startedAt.getTime()), now.getTime()));
}

/**
 * Settle every shift that should no longer be running.
 *
 * Silence first: a shift whose page stopped saying "still here" ends at its last beat. A
 * shift with no beat at all is one from before this existed, or one opened seconds ago;
 * either way its start stands in, so nothing is ever closed before it began.
 *
 * Then the backstop, for the tab still beating on a machine nobody is at.
 *
 * Called from the sweeper on a timer *and* lazily wherever hours are read, so an answer is
 * never wrong because a background job missed a tick.
 */
async function settleOpenShifts(users: { id: string; timezone: string }[], now = new Date()) {
  if (users.length === 0) return 0;
  const ids = users.map((u) => u.id);
  const silentSince = new Date(now.getTime() - GRACE_MINUTES * 60_000);
  const abandonedSince = new Date(now.getTime() - ABANDONED_AFTER_HOURS * HOUR);

  const gone = await Shift.find({
    user: { $in: ids },
    endedAt: null,
    startedAt: { $lt: silentSince },
    $or: [{ lastBeatAt: { $lt: silentSince } }, { lastBeatAt: null }],
  });
  for (const shift of gone) {
    const quietAt = shift.lastBeatAt ?? shift.startedAt;
    shift.endedAt = new Date(Math.max(quietAt.getTime(), shift.startedAt.getTime()));
    shift.endedBy = "DISCONNECT";
    shift.endedAutomatically = true;
    await shift.save();
  }

  const abandoned = await Shift.find({ user: { $in: ids }, endedAt: null, startedAt: { $lt: abandonedSince } });
  for (const shift of abandoned) {
    const zone = users.find((u) => u.id === String(shift.user))?.timezone ?? "UTC";
    shift.endedAt = await likelyEnd(String(shift.user), shift.startedAt, zone, now);
    shift.endedBy = "SYSTEM";
    shift.endedAutomatically = true;
    await shift.save();
  }

  return gone.length + abandoned.length;
}

/**
 * The sweep, for everybody.
 *
 * Without it a shift stays open in the database until somebody happens to read it, and
 * "who is in right now" would be answered by whoever last opened a page.
 */
export async function settleEveryone() {
  const people = await User.find({ active: true }).select("timezone").lean();
  return settleOpenShifts(people.map((p) => ({ id: String(p._id), timezone: p.timezone ?? "UTC" })));
}

/**
 * "Still here", from the page of the person it belongs to.
 *
 * Throttled: the page asks every half minute and the write only happens when the last one
 * is getting old, so this costs about one small update per person per minute.
 */
async function beat(userId: string, now: Date) {
  const open = await Shift.findOne({ user: userId, endedAt: null }).select("lastBeatAt").lean();
  if (!open) return;
  const last = open.lastBeatAt?.getTime() ?? 0;
  if (now.getTime() - last > 20_000) await Shift.updateOne({ _id: open._id }, { lastBeatAt: now });
}

/** Minutes of `shift` that fall inside [from, to). An open shift counts up to `now`. */
function minutesWithin(shift: ShiftRow, from: Date, to: Date, now: Date) {
  const start = Math.max(shift.startedAt.getTime(), from.getTime());
  const end = Math.min((shift.endedAt ?? now).getTime(), to.getTime());
  return end <= start ? 0 : Math.round((end - start) / 60000);
}

/**
 * The week a date falls in, Monday to Monday, as real instants in the person's own zone.
 * Not UTC days: a 9am start in Beirut belongs to Monday there, whatever UTC calls it.
 */
function localWeek(instant: Date, zone: string) {
  const p = utcToZoned(instant, zone);
  const midnight = zonedToUtc(p.year, p.month, p.day, 0, zone);
  const back = (p.dayOfWeek + 6) % 7;
  const start = new Date(midnight.getTime() - back * 24 * HOUR);
  // Built from calendar parts rather than +7 days so a clock change does not shorten it.
  const sp = utcToZoned(start, zone);
  const end = zonedToUtc(sp.year, sp.month, sp.day + 7, 0, zone);
  return { start, end };
}

/**
 * Per-day totals across the week.
 *
 * The date goes out as a plain calendar date rather than an instant: local midnight in
 * Beirut is the previous day in UTC, so a browser formatting the instant would label
 * Monday's hours "Sunday". Which day is today is decided here too, in the zone the person
 * actually keeps.
 */
function breakdown(shifts: ShiftRow[], weekStart: Date, zone: string, now: Date) {
  const days: { date: string; minutes: number; today: boolean }[] = [];
  const p = utcToZoned(weekStart, zone);
  const n = utcToZoned(now, zone);
  const iso = (d: { year: number; month: number; day: number }) =>
    `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
  for (let i = 0; i < 7; i += 1) {
    const from = zonedToUtc(p.year, p.month, p.day + i, 0, zone);
    const to = zonedToUtc(p.year, p.month, p.day + i + 1, 0, zone);
    const parts = utcToZoned(from, zone);
    days.push({
      date: iso(parts),
      minutes: shifts.reduce((sum, s) => sum + minutesWithin(s, from, to, now), 0),
      today: iso(parts) === iso(n),
    });
  }
  return days;
}

/** Somebody's own clock: what is running, what today and this week add up to. */
export async function myShifts(user: UserDoc, weekParam?: string) {
  const now = new Date();
  // Settle first, then beat: a page coming back after five minutes away must find the
  // shift already closed at the moment it went quiet, not revive it with a late beat.
  await settleOpenShifts([{ id: user.id, timezone: user.timezone }], now);
  await beat(user.id, now);

  const anchor = weekParam && !Number.isNaN(Date.parse(weekParam)) ? new Date(weekParam) : now;
  const { start, end } = localWeek(anchor, user.timezone);
  const [open, inWeek, lastClosed] = await Promise.all([
    Shift.findOne({ user: user._id, endedAt: null }).lean(),
    // A shift that began before the week but ran into it still owes it hours.
    Shift.find({ user: user._id, startedAt: { $lt: end }, $or: [{ endedAt: null }, { endedAt: { $gt: start } }] })
      .sort({ startedAt: -1 })
      .lean(),
    Shift.findOne({ user: user._id, endedAutomatically: true, correctedAt: null }).sort({ startedAt: -1 }).lean(),
  ]);

  const shifts = inWeek.map(row);
  const today = startOfLocalDay(now, user.timezone);
  const tp = utcToZoned(today, user.timezone);
  const tomorrow = zonedToUtc(tp.year, tp.month, tp.day + 1, 0, user.timezone);

  return {
    open: open ? row(open) : null,
    /**
     * The last end the person did not punch themselves, so it is not something they find
     * out about at payroll. Carries its reason: "the site closed" and "you left this
     * running overnight" want different words.
     */
    guessed: lastClosed && lastClosed.endedAt && lastClosed.endedAt.getTime() > now.getTime() - 7 * 24 * HOUR ? row(lastClosed) : null,
    todayMinutes: shifts.reduce((s, sh) => s + minutesWithin(sh, today, tomorrow, now), 0),
    weekStart: start,
    weekMinutes: shifts.reduce((s, sh) => s + minutesWithin(sh, start, end, now), 0),
    days: breakdown(shifts, start, user.timezone, now),
    shifts,
  };
}

export async function checkIn(user: UserDoc) {
  const now = new Date();
  await settleOpenShifts([{ id: user.id, timezone: user.timezone }], now);
  if (await Shift.exists({ user: user._id, endedAt: null })) throw badRequest("You are already checked in.");
  await Shift.create({ user: user._id, startedAt: now, endedAt: null, lastBeatAt: now });
  return myShifts(user);
}

export async function checkOut(user: UserDoc) {
  const open = await Shift.findOne({ user: user._id, endedAt: null });
  if (!open) throw badRequest("You are not checked in.");
  open.endedAt = new Date();
  open.endedBy = "THEM";
  open.endedAutomatically = false;
  await open.save();
  return myShifts(user);
}

const correction = z.object({
  /** When the shift really ended. */
  endedAt: z.coerce.date(),
});

/**
 * Fix an end the server guessed.
 *
 * Only one's own, only an end, and only one the server wrote: a check out somebody made
 * themselves is already the truth, and a start time that could be moved is a start time
 * that means nothing.
 */
export async function correctShift(user: UserDoc, id: string, input: unknown) {
  if (!isId(id)) throw notFound("Shift not found.");
  const shift = await Shift.findOne({ _id: id, user: user._id });
  if (!shift) throw notFound("Shift not found.");
  if (!shift.endedAutomatically) throw badRequest("Only a shift the system closed for you can be corrected.");

  const { endedAt } = parse(correction, input);
  if (endedAt.getTime() < shift.startedAt.getTime()) throw badRequest("A shift cannot end before it started.");
  if (endedAt.getTime() > Date.now()) throw badRequest("That is in the future.");

  shift.endedAt = endedAt;
  shift.correctedAt = new Date();
  await shift.save();
  return myShifts(user);
}

/**
 * Hours worked per person for a week, for the workload table.
 *
 * Same access as the rest of that screen: everybody sees their own, and the people who
 * already see the whole company's load see the whole company's hours.
 */
export async function weekMinutesByUser(viewer: UserDoc, weekStartDate: Date) {
  const now = new Date();
  // The week arrives as a calendar date; the hours in it are real instants, so the two
  // ends are resolved in the zone the reader is reading the screen in. Left as UTC
  // midnight, an early Monday start in Beirut would land in last week's total.
  const d = utcToZoned(weekStartDate, "UTC");
  const weekStart = zonedToUtc(d.year, d.month, d.day, 0, viewer.timezone);
  const weekEnd = zonedToUtc(d.year, d.month, d.day + 7, 0, viewer.timezone);
  const people = await User.find(canSeeAllTasks(viewer) ? { active: true } : { _id: viewer._id })
    .select("timezone")
    .lean();
  await settleOpenShifts(people.map((p) => ({ id: String(p._id), timezone: p.timezone ?? "UTC" })), now);

  const shifts = await Shift.find({
    user: { $in: people.map((p) => p._id) },
    startedAt: { $lt: weekEnd },
    $or: [{ endedAt: null }, { endedAt: { $gt: weekStart } }],
  })
    .select("user startedAt endedAt")
    .lean();

  const byUser = new Map<string, number>();
  for (const s of shifts) {
    const key = String(s.user);
    byUser.set(key, (byUser.get(key) ?? 0) + minutesWithin(row(s), weekStart, weekEnd, now));
  }
  return byUser;
}

// ── The attendance report ──

/**
 * Who was in, and when, day by day.
 *
 * Times are shown in the clock of the person who punched them: "Hassan checked in at
 * 09:03" has to mean his 09:03, not the reader's. Only days with shifts appear — a table
 * padded with every empty weekend is a table nobody reads to the bottom of.
 */
export type AttendanceDay = {
  date: string;
  weekday: string;
  userId: string;
  name: string;
  title: string;
  team: string | null;
  timezone: string;
  firstIn: string;
  lastOut: string | null;
  shiftCount: number;
  minutes: number;
  /**
   * Every punch of the day, in order.
   *
   * Somebody in and out three times has three pairs, and all six times are theirs to see:
   * a row collapsed to the first in and the last out reads like one long day and quietly
   * hides when they were away.
   */
  punches: { in: string; out: string | null; minutes: number; closedBy: PunchEnd }[];
  /** True when any part of the day was closed by the server rather than by the person. */
  guessed: boolean;
};

export type AttendanceShift = {
  date: string;
  userId: string;
  name: string;
  checkedIn: string;
  checkedOut: string | null;
  minutes: number;
  closedBy: PunchEnd;
};

/** How a punch ended, as the report says it. */
export type PunchEnd = "them" | "disconnect" | "system" | "running";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const asIsoDate = (d: { year: number; month: number; day: number }) =>
  `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;

const asClock = (instant: Date, zone: string) => {
  const p = utcToZoned(instant, zone);
  return `${String(Math.floor(p.minute / 60)).padStart(2, "0")}:${String(p.minute % 60).padStart(2, "0")}`;
};

/** A plain YYYY-MM-DD, or null if it is not one. */
const parseDay = (value?: string) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split("-").map(Number) as [number, number, number] : null);

export async function attendance(viewer: UserDoc, query: { from?: string; to?: string; user?: string }) {
  const now = new Date();
  const zone = viewer.timezone;

  // Defaults to the week being lived in, which is what an admin opening this wants to see.
  const todayParts = utcToZoned(now, zone);
  const defaultWeek = localWeek(now, zone);
  const fromParts = parseDay(query.from);
  const toParts = parseDay(query.to);
  const from = fromParts ? zonedToUtc(fromParts[0], fromParts[1], fromParts[2], 0, zone) : defaultWeek.start;
  const to = toParts
    ? zonedToUtc(toParts[0], toParts[1], toParts[2] + 1, 0, zone)
    : zonedToUtc(todayParts.year, todayParts.month, todayParts.day + 1, 0, zone);

  const people = await User.find({ active: true, ...STAFF, ...(query.user && isId(query.user) ? { _id: query.user } : {}) })
    .sort({ name: 1 })
    .select("name title timezone department")
    .populate("department", "name")
    .lean();

  await settleOpenShifts(people.map((p) => ({ id: String(p._id), timezone: p.timezone ?? "UTC" })), now);

  const shifts = await Shift.find({
    user: { $in: people.map((p) => p._id) },
    startedAt: { $lt: to },
    $or: [{ endedAt: null }, { endedAt: { $gt: from } }],
  })
    .sort({ startedAt: 1 })
    .lean();

  const byId = new Map(people.map((p) => [String(p._id), p]));
  const days = new Map<string, AttendanceDay>();
  const rows: AttendanceShift[] = [];

  for (const s of shifts) {
    const person = byId.get(String(s.user));
    if (!person) continue;
    const personZone = person.timezone ?? "UTC";
    // The day a shift belongs to is the day it began, in the puncher's own clock. A shift
    // that runs past midnight stays on the day somebody started work, which is the day
    // they would name if asked.
    const localStart = utcToZoned(s.startedAt, personZone);
    const date = asIsoDate(localStart);
    const minutes = minutesWithin(row(s), from, to, now);
    const dept = person.department as unknown as { name: string } | null;

    const closedBy: PunchEnd = !s.endedAt
      ? "running"
      : s.endedBy === "DISCONNECT"
        ? "disconnect"
        : s.endedBy === "SYSTEM" || s.endedAutomatically
          ? "system"
          : "them";
    const punch = { in: asClock(s.startedAt, personZone), out: s.endedAt ? asClock(s.endedAt, personZone) : null, minutes, closedBy };

    rows.push({
      date,
      userId: String(person._id),
      name: person.name,
      checkedIn: punch.in,
      checkedOut: punch.out,
      minutes,
      closedBy,
    });

    const key = `${date}|${String(person._id)}`;
    const existing = days.get(key);
    if (existing) {
      existing.lastOut = punch.out;
      existing.shiftCount += 1;
      existing.minutes += minutes;
      existing.punches.push(punch);
      existing.guessed = existing.guessed || !!s.endedAutomatically;
    } else {
      days.set(key, {
        date,
        weekday: WEEKDAYS[localStart.dayOfWeek] ?? "",
        userId: String(person._id),
        name: person.name,
        title: person.title,
        team: dept?.name ?? null,
        timezone: personZone,
        firstIn: asClock(s.startedAt, personZone),
        lastOut: s.endedAt ? asClock(s.endedAt, personZone) : null,
        shiftCount: 1,
        minutes,
        punches: [punch],
        guessed: !!s.endedAutomatically,
      });
    }
  }

  const sorted = [...days.values()].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
  const totals = people
    .map((p) => ({
      id: String(p._id),
      name: p.name,
      title: p.title,
      minutes: sorted.filter((d) => d.userId === String(p._id)).reduce((sum, d) => sum + d.minutes, 0),
      days: sorted.filter((d) => d.userId === String(p._id)).length,
    }))
    .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));

  const dateOf = (instant: Date) => asIsoDate(utcToZoned(instant, zone));
  return {
    from: dateOf(from),
    // `to` is the exclusive end of the range; the report is read as the last day in it.
    to: dateOf(new Date(to.getTime() - 60_000)),
    days: sorted,
    shifts: rows.reverse(),
    totals,
    people: people.map((p) => ({ id: String(p._id), name: p.name })),
  };
}

const hours = (minutes: number) => Math.round((minutes / 60) * 100) / 100;

/** The same report as the bytes of a spreadsheet. */
export async function attendanceWorkbook(viewer: UserDoc, query: { from?: string; to?: string; user?: string }) {
  const report = await attendance(viewer, query);
  const closedBy = {
    them: "Checked out",
    disconnect: "Site closed",
    system: "Left running — closed by system",
    running: "Still checked in",
  } as const;

  const workbook = buildWorkbook([
    {
      name: "By day",
      columns: [
        { header: "Date", width: 12 },
        { header: "Day", width: 6 },
        { header: "Person", width: 24 },
        { header: "Job title", width: 22 },
        { header: "Team", width: 18 },
        { header: "Checked in", width: 11 },
        { header: "Checked out", width: 12 },
        { header: "Shifts", width: 7 },
        { header: "All times", width: 34 },
        { header: "Hours", width: 8 },
        { header: "Note", width: 22 },
      ],
      rows: report.days.map((d) => [
        d.date,
        d.weekday,
        d.name,
        d.title,
        d.team,
        d.firstIn,
        d.lastOut ?? "still checked in",
        d.shiftCount,
        d.punches.map((p) => `${p.in}–${p.out ?? "…"}`).join(", "),
        hours(d.minutes),
        d.punches.some((p) => p.closedBy === "disconnect") ? "Ended when the site closed" : d.guessed ? "Left running — closed by system" : null,
      ]),
    },
    {
      name: "Every shift",
      columns: [
        { header: "Date", width: 12 },
        { header: "Person", width: 24 },
        { header: "Checked in", width: 11 },
        { header: "Checked out", width: 12 },
        { header: "Hours", width: 8 },
        { header: "Closed by", width: 18 },
      ],
      rows: report.shifts.map((s) => [s.date, s.name, s.checkedIn, s.checkedOut ?? "", hours(s.minutes), closedBy[s.closedBy]]),
    },
    {
      name: "Totals",
      columns: [
        { header: "Person", width: 24 },
        { header: "Job title", width: 22 },
        { header: "Days worked", width: 13 },
        { header: "Hours", width: 8 },
      ],
      rows: report.totals.map((t) => [t.name, t.title, t.days, hours(t.minutes)]),
    },
  ]);

  return { workbook, filename: `apex-attendance-${report.from}-to-${report.to}.xlsx` };
}
