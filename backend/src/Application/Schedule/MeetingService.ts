// Meetings: details, form options, create/update/delete (managers) and RSVP (attendees).
import { z } from "zod";
import { Meeting, User, type UserDoc } from "../../Model";
import { isId } from "../../Infrastructure/Database/database";
import { forbidden, notFound } from "../Common/errors";
import { isManager, sameId } from "../Common/permissions";
import { parse } from "../Common/validation";
import { logActivity, notify } from "../Common/activity";
import { mailMeetingInvite } from "../Common/mail";
import { signRsvp, verifyRsvp } from "../../Infrastructure/Security/rsvpToken";
import { config } from "../../Infrastructure/Config/config";
import { DAYS } from "../Shared/constants";
import { formatRange, parseMinute, weekStartMonday } from "../Shared/time";
import { loadMeetings, loadTeam, meetingConflicts, zoneOptions } from "./ScheduleData";

export const MEETINGS_LINK = "/schedule?tab=meetings";

export function validZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Who may change a meeting once it exists: whoever called it, and the managers.
 *
 * Anybody can book a meeting — needing a manager to arrange a conversation is how
 * meetings end up happening in WhatsApp instead. Changing one is narrower, because an
 * attendee is not the organiser: moving somebody else's meeting, or cancelling the
 * weekly team meeting from a member's account, is a different act from booking your own.
 */
function assertOrganiser(user: UserDoc, meeting: { organizer?: unknown; title?: string }) {
  if (isManager(user) || sameId(meeting.organizer as string, user.id)) return;
  throw forbidden("Only whoever called this meeting can change it.");
}

/** Loading one to edit follows the same rule as saving it: no form you cannot submit. */
export async function getMeeting(user: UserDoc, id: string) {
  if (!isId(id)) throw notFound("Meeting not found.");
  const [meeting] = await loadMeetings({ _id: id });
  if (!meeting) throw notFound("Meeting not found.");
  assertOrganiser(user, { organizer: meeting.organizerId });
  const team = await loadTeam();
  return {
    meeting,
    conflicts: meetingConflicts(meeting, team, weekStartMonday(new Date(), user.timezone)),
  };
}

/** People + zones for the meeting form. */
export async function formOptions() {
  const team = await loadTeam();
  return {
    people: team.map(({ availability: _a, ...p }) => p),
    zones: zoneOptions(team),
  };
}

const hhmm = z
  .string()
  .transform((v) => parseMinute(v))
  .refine((v): v is number => v !== null, "Use HH:MM (24-hour clock).");

const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.")
  .transform((v) => new Date(`${v}T00:00:00.000Z`));
const optionalIsoDay = z.union([z.literal("").transform(() => null), z.null(), isoDay]).optional();
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

const meetingSchema = z
  .object({
    title: z.string().trim().min(2, "Give the meeting a title.").max(120),
    purpose: optText(200),
    agenda: optText(4000),
    location: optText(300),
    recurrence: z.enum(["WEEKLY", "ONCE"]),
    dayOfWeek: z.coerce.number().int().min(0).max(6).optional().nullable(),
    date: optionalIsoDay,
    start: hhmm,
    end: hhmm,
    timezone: z.string().refine(validZone, "Unknown time zone."),
    validFrom: optionalIsoDay,
    validUntil: optionalIsoDay,
    attendees: z.array(z.string().refine(isId, "Invalid attendee.")).min(1, "Pick at least one attendee."),
  })
  .refine((m) => m.end > m.start, { message: "End time must be after the start time.", path: ["end"] })
  .refine((m) => m.recurrence === "ONCE" || (m.dayOfWeek !== undefined && m.dayOfWeek !== null), {
    message: "Pick a day.",
    path: ["dayOfWeek"],
  })
  .refine((m) => m.recurrence === "WEEKLY" || !!m.date, { message: "Pick a date.", path: ["date"] })
  .refine((m) => !m.validFrom || !m.validUntil || m.validUntil >= m.validFrom, {
    message: "'Valid until' must be after 'Valid from'.",
    path: ["validUntil"],
  });

type MeetingInput = z.infer<typeof meetingSchema>;

function meetingData(m: MeetingInput) {
  return {
    title: m.title,
    purpose: m.purpose,
    agenda: m.agenda,
    location: m.location,
    recurrence: m.recurrence,
    dayOfWeek: m.recurrence === "WEEKLY" ? m.dayOfWeek! : null,
    date: m.recurrence === "ONCE" ? m.date! : null,
    startMinute: m.start,
    endMinute: m.end,
    timezone: m.timezone,
    validFrom: m.recurrence === "WEEKLY" ? (m.validFrom ?? null) : null,
    validUntil: m.recurrence === "WEEKLY" ? (m.validUntil ?? null) : null,
  };
}

function whenText(m: MeetingInput) {
  return m.recurrence === "WEEKLY"
    ? `every ${DAYS[m.dayOfWeek!]} ${formatRange(m.start, m.end)} (${m.timezone})`
    : `${m.date!.toISOString().slice(0, 10)} ${formatRange(m.start, m.end)} (${m.timezone})`;
}

/**
 * Email everybody invited, each with their own pair of answer links.
 *
 * Per person rather than one message to all of them: the links say who is answering, and
 * a shared one would let whoever clicks first answer for everybody. Best-effort, like
 * every other send — the meeting is already in the schedule by the time this runs.
 */
async function inviteByEmail(
  meeting: { id: string; title: string; purpose?: string | null; agenda?: string | null; location?: string | null; timezone?: string },
  when: string,
  attendeeIds: string[],
  organizerName: string,
  kind: "new" | "updated" | "cancelled",
) {
  const people = await User.find({ _id: { $in: attendeeIds }, active: true }).select("name email").lean();
  const everyone = people.map((p) => p.name);
  const openUrl = `${config.appUrl}${MEETINGS_LINK}#m-${meeting.id}`;
  for (const p of people) {
    if (!p.email) continue;
    const [confirm, decline] =
      kind === "cancelled"
        ? [undefined, undefined]
        : await Promise.all([signRsvp(meeting.id, String(p._id), "CONFIRMED"), signRsvp(meeting.id, String(p._id), "DECLINED")]);
    await mailMeetingInvite({
      to: { name: p.name, email: p.email },
      kind,
      meeting: {
        title: meeting.title,
        purpose: meeting.purpose ?? null,
        agenda: meeting.agenda ?? null,
        when,
        location: meeting.location ?? null,
        organizer: organizerName,
        attendees: everyone,
      },
      confirmUrl: confirm ? `${config.appUrl}/api/meetings/rsvp/${confirm}` : undefined,
      declineUrl: decline ? `${config.appUrl}/api/meetings/rsvp/${decline}` : undefined,
      openUrl,
    });
  }
}

async function checkAttendees(ids: string[]) {
  const unique = [...new Set(ids)];
  const count = await User.countDocuments({ _id: { $in: unique }, active: true });
  if (count !== unique.length) throw notFound("One of the attendees no longer exists.");
  return unique;
}

export async function createMeeting(user: UserDoc, input: unknown) {
  const m = parse(meetingSchema, input);
  const attendees = await checkAttendees(m.attendees);
  const created = await Meeting.create({
    ...meetingData(m),
    organizer: user._id,
    attendees: attendees.map((id) => ({ user: id, status: id === user.id ? "CONFIRMED" : "PENDING" })),
  });
  const when = whenText(m);
  await logActivity({ actor: user.id, entity: "Meeting", entityId: created.id, action: "created", summary: `scheduled "${m.title}" — ${when}`, link: MEETINGS_LINK });
  for (const a of attendees) {
    await notify({ user: a, actor: user.id, title: `New meeting: ${m.title}`, body: `${when}. Please confirm or decline.`, link: `${MEETINGS_LINK}#m-${created.id}` });
  }
  await inviteByEmail({ id: created.id as string, ...meetingData(m) }, when, attendees, user.name, "new");
  return { id: created.id as string };
}

export async function updateMeeting(user: UserDoc, id: string, input: unknown) {
  if (!isId(id)) throw notFound("Meeting not found.");
  const existing = await Meeting.findById(id);
  if (!existing) throw notFound("This meeting no longer exists.");
  assertOrganiser(user, existing);
  const m = parse(meetingSchema, input);
  const attendees = await checkAttendees(m.attendees);
  // Existing attendees keep their RSVP; new ones start as pending.
  const keep = new Map(existing.attendees.map((a) => [String(a.user), a.status]));
  existing.set({
    ...meetingData(m),
    attendees: attendees.map((uid) => ({ user: uid, status: keep.get(uid) ?? "PENDING" })),
  });
  await existing.save();
  const when = whenText(m);
  await logActivity({ actor: user.id, entity: "Meeting", entityId: existing.id, action: "updated", summary: `updated meeting "${m.title}" — ${when}`, link: MEETINGS_LINK });
  for (const a of attendees) {
    await notify({ user: a, actor: user.id, title: `Meeting updated: ${m.title}`, body: `${when}. Please confirm or decline.`, link: `${MEETINGS_LINK}#m-${existing.id}` });
  }
  await inviteByEmail({ id: existing.id as string, ...meetingData(m) }, when, attendees, user.name, "updated");
  return { id: existing.id as string };
}

export async function deleteMeeting(user: UserDoc, id: string) {
  if (!isId(id)) throw notFound("Meeting not found.");
  const found = await Meeting.findById(id);
  if (!found) throw notFound("This meeting no longer exists.");
  assertOrganiser(user, found);
  const meeting = await Meeting.findByIdAndDelete(id);
  if (!meeting) throw notFound("This meeting no longer exists.");
  await logActivity({ actor: user.id, entity: "Meeting", entityId: meeting.id, action: "deleted", summary: `cancelled meeting "${meeting.title}"`, link: MEETINGS_LINK });
  for (const a of meeting.attendees) {
    await notify({ user: a.user, actor: user.id, title: `Meeting cancelled: ${meeting.title}`, link: MEETINGS_LINK });
  }
  const cancelledWhen =
    meeting.recurrence === "WEEKLY"
      ? `every ${DAYS[meeting.dayOfWeek ?? 0]} ${formatRange(meeting.startMinute, meeting.endMinute)} (${meeting.timezone})`
      : `${meeting.date?.toISOString().slice(0, 10) ?? ""} ${formatRange(meeting.startMinute, meeting.endMinute)} (${meeting.timezone})`;
  await inviteByEmail(
    { id: String(meeting._id), title: meeting.title, purpose: meeting.purpose, agenda: meeting.agenda, location: meeting.location },
    cancelledWhen,
    meeting.attendees.map((a) => String(a.user)),
    user.name,
    "cancelled",
  );
}

/** Attendee answers for themselves: CONFIRMED | DECLINED | PENDING. */
export async function rsvp(user: UserDoc, id: string, input: unknown) {
  if (!isId(id)) throw notFound("Meeting not found.");
  const { status } = parse(z.object({ status: z.enum(["CONFIRMED", "DECLINED", "PENDING"]) }), input);
  const meeting = await Meeting.findOneAndUpdate(
    { _id: id, "attendees.user": user._id },
    { $set: { "attendees.$.status": status } },
    { new: true },
  );
  if (!meeting) throw notFound("You're not invited to this meeting.");
  const verb = status === "CONFIRMED" ? "confirmed" : status === "DECLINED" ? "declined" : "reset their answer for";
  await logActivity({ actor: user.id, entity: "Meeting", entityId: meeting.id, action: "rsvp", summary: `${verb} "${meeting.title}"`, link: MEETINGS_LINK });
  await notify({ user: meeting.organizer, actor: user.id, title: `${user.name} ${verb} "${meeting.title}"`, link: `${MEETINGS_LINK}#m-${meeting.id}` });
  return { status };
}

/**
 * Answering from the email.
 *
 * The same write as answering in the portal, reached without a session — the link proves
 * who it is for and what it says. Nothing is trusted from the request itself: the id, the
 * person and the answer all come out of the signature, so the only thing a caller can
 * change is which signed link they click.
 */
export async function rsvpByToken(token: string) {
  const claim = await verifyRsvp(token);
  if (!claim) return { ok: false as const, reason: "This link is not valid any more." };

  const meeting = await Meeting.findById(claim.meetingId);
  if (!meeting) return { ok: false as const, reason: "This meeting is no longer on the schedule." };
  const attendee = meeting.attendees.find((a) => String(a.user) === claim.userId);
  if (!attendee) return { ok: false as const, reason: "You are not on the list for this meeting." };

  attendee.status = claim.answer;
  await meeting.save();
  const person = await User.findById(claim.userId).select("name").lean();
  await logActivity({
    actor: claim.userId,
    entity: "Meeting",
    entityId: meeting.id,
    action: "updated",
    summary: `${person?.name ?? "Somebody"} ${claim.answer === "CONFIRMED" ? "confirmed" : "declined"} "${meeting.title}" by email`,
    link: MEETINGS_LINK,
  });
  return { ok: true as const, answer: claim.answer, title: meeting.title, name: person?.name ?? "" };
}
