// Weekly availability windows: each person edits their own; managers edit anyone's.
import { z } from "zod";
import { Availability, User, type UserDoc, STAFF } from "../../Model";
import { isId } from "../../Infrastructure/Database/database";
import { badRequest, forbidden, notFound } from "../Common/errors";
import { parse } from "../Common/validation";
import { isManager } from "../Common/permissions";
import { logActivity, notify } from "../Common/activity";
import { AVAILABILITY_KINDS, DAYS } from "../Shared/constants";
import { parseMinute } from "../Shared/time";
import { zoneOptions } from "./ScheduleData";

/** "me" resolves to the acting user; others require manager rights. */
function resolveTarget(user: UserDoc, userParam: string) {
  const userId = userParam === "me" ? (user.id as string) : userParam;
  if (!isId(userId)) throw notFound("Person not found.");
  if (userId !== user.id && !isManager(user)) throw forbidden("You can only edit your own availability.");
  return userId;
}

export async function getAvailability(user: UserDoc, userParam: string) {
  const userId = resolveTarget(user, userParam);
  const target = await User.findById(userId).select("name title avatarUrl timezone");
  if (!target) throw notFound("Person not found.");
  const windows = await Availability.find({ user: userId }).sort({ dayOfWeek: 1, startMinute: 1 });
  const team = isManager(user) ? await User.find({ active: true, ...STAFF }).sort({ name: 1 }).select("name") : [];
  return {
    user: target,
    zoneLabel: zoneOptions([target]).find((z) => z.value === target.timezone)?.label ?? target.timezone,
    windows,
    team,
  };
}

const windowSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    kind: z.enum(AVAILABILITY_KINDS),
    start: z.string().optional().default(""),
    end: z.string().optional().default(""),
    note: z.string().trim().max(200).optional().nullable(),
  })
  .transform((w, ctx) => {
    if (w.kind === "OFF" || w.kind === "UNSPECIFIED") {
      return { dayOfWeek: w.dayOfWeek, kind: w.kind, startMinute: 0, endMinute: 0, note: w.note || null };
    }
    const start = parseMinute(w.start);
    let end = parseMinute(w.end);
    // Both ends of a window are picked from a clock, and a clock cannot say 24:00 — it
    // stops at 23:59. So an end of 00:00 is read as midnight at the end of the day, which
    // is the only thing it can honestly mean: a window that ends before it begins is not
    // a window. "24:00" typed directly still works.
    //
    // That includes 00:00 to 00:00, which is a whole day. It was excluded by asking for a
    // start after midnight, so the one window somebody is most likely to want — all of it
    // — was the one that could not be saved.
    if (end === 0 && start !== null) end = 24 * 60;
    if (start === null || end === null || end <= start) {
      ctx.addIssue({
        code: "custom",
        message: `${DAYS[w.dayOfWeek]}: each window needs a start and an end after it. An end of 00:00 means midnight, so 00:00 to 00:00 is the whole day.`,
      });
      return z.NEVER;
    }
    return { dayOfWeek: w.dayOfWeek, kind: w.kind, startMinute: start, endMinute: end, note: w.note || null };
  });

/** Replace all of a person's windows. Input: { windows: [{ dayOfWeek, kind, start, end, note }] } */
export async function replaceAvailability(user: UserDoc, userParam: string, input: unknown) {
  const userId = resolveTarget(user, userParam);
  const target = await User.findById(userId).select("name");
  if (!target) throw notFound("This person no longer exists.");

  const { windows } = parse(z.object({ windows: z.array(windowSchema).max(100) }), input);

  // Two windows of the same kind overlapping on one day is almost always a typo. Two of
  // different kinds is not: a work window and a contact window answer different questions
  // — when someone is at work, and when they can be reached — and for most people the
  // honest answer is the same hours twice. Refusing that made the pair unsayable, so the
  // overlap is only compared within a kind.
  const KIND_LABELS: Record<string, string> = { WORK: "Work", AVAILABLE: "Contact" };
  const seen = new Map<string, { startMinute: number; endMinute: number }[]>();
  for (const w of windows) {
    if (w.kind === "OFF" || w.kind === "UNSPECIFIED") continue;
    const key = `${w.dayOfWeek}:${w.kind}`;
    const list = seen.get(key) ?? [];
    if (list.some((o) => w.startMinute < o.endMinute && o.startMinute < w.endMinute)) {
      throw badRequest(`${DAYS[w.dayOfWeek]}: two ${KIND_LABELS[w.kind] ?? w.kind} windows overlap.`);
    }
    list.push(w);
    seen.set(key, list);
  }

  await Availability.deleteMany({ user: userId });
  if (windows.length) await Availability.insertMany(windows.map((w) => ({ ...w, user: userId })));

  await logActivity({
    actor: user.id,
    entity: "User",
    entityId: userId,
    action: "availability",
    summary: userId === user.id ? "updated their availability" : `updated ${target.name}'s availability`,
    link: "/schedule?tab=availability",
  });
  if (userId !== user.id) {
    await notify({ user: userId, actor: user.id, title: `${user.name} updated your availability`, link: "/schedule/availability" });
  }
  return { windows: await Availability.find({ user: userId }).sort({ dayOfWeek: 1, startMinute: 1 }) };
}
