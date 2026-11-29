import { Availability, Meeting } from "../../Model";
import type { People } from "./people";

// "18:30" -> 1110
const t = (s: string) => {
  const [hh, mm] = s.split(":").map(Number);
  return hh! * 60 + mm!;
};
const SUN = 0, MON = 1, TUE = 2, WED = 3, THU = 4, FRI = 5, SAT = 6;

type Slot = [day: number, start: string, end: string, kind?: string, note?: string];

export async function seedSchedule(p: People) {
  // Starting windows, in each person's own time zone. These are what the Schedule page
  // draws and what "Find a time" searches, so they are worth correcting early — each
  // person can edit their own on Schedule → Availability.
  const availability: Record<string, Slot[]> = {
    [p.gabriel.id]: [
      ...[MON, TUE, WED, THU, FRI].map((d): Slot => [d, "09:00", "17:00", "WORK"]),
      [SAT, "00:00", "00:00", "OFF", "Day off"],
      [SUN, "00:00", "00:00", "OFF", "Day off"],
    ],
    [p.elie.id]: [
      ...[MON, TUE, WED, THU, FRI].map((d): Slot => [d, "09:30", "18:00", "WORK", "Support any time via WhatsApp"]),
      [SAT, "00:00", "00:00", "UNSPECIFIED", "On call for releases; confirm before booking"],
      [SUN, "00:00", "00:00", "OFF", "Day off"],
    ],
    [p.theresa.id]: [
      ...[MON, TUE, WED, THU, FRI].map((d): Slot => [d, "09:00", "17:30", "WORK"]),
      [SAT, "00:00", "00:00", "OFF", "Day off"],
      [SUN, "00:00", "00:00", "OFF", "Day off"],
    ],
    [p.robert.id]: [
      // Sales keeps a later start and a later finish, to overlap client calls.
      ...[MON, TUE, WED, THU].map((d): Slot => [d, "10:00", "19:00", "WORK"]),
      [FRI, "10:00", "16:00", "WORK"],
      [SAT, "00:00", "00:00", "OFF", "Day off"],
      [SUN, "00:00", "00:00", "OFF", "Day off"],
    ],
  };

  for (const [userId, slots] of Object.entries(availability)) {
    await Availability.insertMany(
      slots.map(([dayOfWeek, start, end, kind = "AVAILABLE", note]) => ({
        user: userId,
        dayOfWeek,
        startMinute: t(start),
        endMinute: t(end),
        kind,
        note,
      })),
    );
  }

  // Recurring meetings, anchored to Beirut time. Everyone is in the same zone today, but
  // the Schedule page converts to the viewer's own either way, so an anchor zone has to
  // be named rather than assumed.
  const validFrom = new Date("2026-11-01T00:00:00Z");
  const meetings: {
    title: string;
    purpose: string;
    day: number;
    start: string;
    end: string;
    attendees: { id: string; status?: string }[];
    agenda: string;
  }[] = [
    {
      title: "Weekly team meeting",
      purpose: "Last week's results, this week's commitments, decisions and blockers",
      day: MON,
      start: "10:00",
      end: "10:45",
      attendees: [{ id: p.gabriel.id }, { id: p.elie.id }, { id: p.theresa.id }, { id: p.robert.id }],
      agenda:
        "5 min action review\n15 min team results\n15 min decisions and blockers\n10 min commitments for the week\n\nRecord each action as: owner | deliverable | due date | status | blocker.",
    },
    {
      title: "Gabriel + Elie check-in",
      purpose: "Delivery progress, technical risk and what needs a decision",
      day: TUE,
      start: "11:00",
      end: "11:30",
      attendees: [{ id: p.gabriel.id }, { id: p.elie.id }],
      agenda: CHECKIN_AGENDA,
    },
    {
      title: "Gabriel + Robert pipeline review",
      purpose: "Open deals, proposals out and what delivery needs to prepare for",
      day: WED,
      start: "11:00",
      end: "11:30",
      attendees: [{ id: p.gabriel.id }, { id: p.robert.id }],
      agenda: CHECKIN_AGENDA,
    },
    {
      title: "Gabriel + Theresa check-in",
      purpose: "Campaign progress, content in production and the next dated deliverable",
      day: THU,
      start: "11:00",
      end: "11:30",
      attendees: [{ id: p.gabriel.id }, { id: p.theresa.id }],
      agenda: CHECKIN_AGENDA,
    },
    {
      title: "Delivery review",
      purpose: "Walk through what is in Delivery and what ships next week",
      day: FRI,
      start: "15:00",
      end: "15:45",
      attendees: [{ id: p.elie.id }, { id: p.gabriel.id }, { id: p.theresa.id, status: "PENDING" }],
      agenda:
        "15 min what is ready for review\n15 min what is at risk and why\n15 min what ships next week\n\nBring links to the work itself, not a summary of it.",
    },
  ];

  const created = [];
  for (const m of meetings) {
    created.push(
      await Meeting.create({
        title: m.title,
        purpose: m.purpose,
        agenda: m.agenda,
        recurrence: "WEEKLY",
        dayOfWeek: m.day,
        startMinute: t(m.start),
        endMinute: t(m.end),
        timezone: "Asia/Beirut",
        validFrom,
        organizer: p.gabriel._id,
        attendees: m.attendees.map((a) => ({ user: a.id, status: a.status ?? "CONFIRMED" })),
      }),
    );
  }
  return created;
}

const CHECKIN_AGENDA =
  "10 min completed work\n5 min blockers\n10 min next deliverables\n5 min confirm owner and deadline\n\nBring evidence or links. Move deeper work into a separate working session.";
