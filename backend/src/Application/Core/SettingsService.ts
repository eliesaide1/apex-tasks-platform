// Settings an admin can change without a deploy.
//
// Each key is validated here and nowhere else, so "what may this contain" has one answer.
// Reading is open to the code that needs it; changing is admin-only, enforced by the
// controller.
import { z } from "zod";
import { Setting, type UserDoc } from "../../Model";
import { parse } from "../Common/validation";
import { TASK_STATUSES } from "../Shared/constants";
import { logActivity } from "../Common/activity";

const KEYS = ["clientFollowUpTo", "clientFollowUpCc", "clientFollowUpBcc", "taskStatusEmails"] as const;

const addresses = z
  .array(z.string().trim().toLowerCase().pipe(z.email("Enter valid email addresses.")))
  .max(10, "Ten addresses is plenty.")
  .default([]);

/**
 * Who a client follow-up reaches, on top of the people the request already reaches by
 * itself — whoever holds the work, and the approvers.
 *
 * Added to those rather than replacing them: an address here is a standing instruction,
 * while the assignee and the approvers are facts about this particular request, and a
 * list that could silently drop the person doing the work would be a worse tool than no
 * list at all. Taking somebody off a line is done by changing who holds the request.
 */
const settingsSchema = z.object({
  clientFollowUpTo: addresses,
  clientFollowUpCc: addresses,
  clientFollowUpBcc: addresses,
  /**
   * Which task statuses email the admins — the CEO and the CTO — when somebody moves a
   * task into them.
   *
   * By status rather than by person, so anybody who joins is covered from their first
   * day without being added to a list somebody has to remember. All of them to begin
   * with, because that is what was asked for; a team that finds every "in progress" too
   * much can take it off here rather than wait for a deploy.
   */
  taskStatusEmails: z.array(z.enum(TASK_STATUSES)).max(10).default([...TASK_STATUSES]),
});

export type Settings = z.infer<typeof settingsSchema>;

/** Every setting, with its default where none has been saved. */
export async function getSettings(): Promise<Settings> {
  const rows = await Setting.find({ key: { $in: [...KEYS] } }).lean();
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const list = (key: string) => (Array.isArray(byKey.get(key)) ? (byKey.get(key) as string[]) : []);
  // Never saved is not the same as deliberately emptied: an untouched portal emails on
  // every status, and a portal where somebody has unticked all four emails on none.
  const statuses = byKey.has("taskStatusEmails") ? list("taskStatusEmails") : [...TASK_STATUSES];
  return {
    clientFollowUpTo: list("clientFollowUpTo"),
    clientFollowUpCc: list("clientFollowUpCc"),
    clientFollowUpBcc: list("clientFollowUpBcc"),
    taskStatusEmails: statuses as Settings["taskStatusEmails"],
  };
}

export async function updateSettings(user: UserDoc, input: unknown) {
  const body = parse(settingsSchema, input);
  // Deduplicated within a line, and across them in the order To, Cc, Bcc: the same
  // mailbox named twice is one copy, and the more open line is the honest one to keep.
  const seen = new Set<string>();
  const clean = (list: string[]) => list.filter((a) => !seen.has(a) && seen.add(a));
  const next: Settings = {
    clientFollowUpTo: clean(body.clientFollowUpTo),
    clientFollowUpCc: clean(body.clientFollowUpCc),
    clientFollowUpBcc: clean(body.clientFollowUpBcc),
    taskStatusEmails: body.taskStatusEmails,
  };
  for (const key of KEYS) await Setting.findOneAndUpdate({ key }, { value: next[key] }, { upsert: true });

  const described = (["clientFollowUpTo", "clientFollowUpCc", "clientFollowUpBcc"] as const)
    .map((k) => `${k.replace("clientFollowUp", "").toLowerCase()}: ${next[k].join(", ") || "nobody"}`)
    .join("; ");
  await logActivity({
    actor: user.id,
    entity: "Setting",
    entityId: "portal",
    action: "updated",
    summary: `updated the email settings — ${described}; task statuses emailing the admins: ${next.taskStatusEmails.join(", ") || "none"}`,
    link: "/admin/settings",
  });
  return next;
}
