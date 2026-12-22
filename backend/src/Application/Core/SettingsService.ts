// Settings an admin can change without a deploy.
//
// Each key is validated here and nowhere else, so "what may this contain" has one answer.
// Reading is open to the code that needs it; changing is admin-only, enforced by the
// controller.
import { z } from "zod";
import { Setting, type UserDoc } from "../../Model";
import { parse } from "../Common/validation";
import { logActivity } from "../Common/activity";

const CLIENT_FOLLOW_UP_CC = "clientFollowUpCc";

const settingsSchema = z.object({
  /**
   * Addresses copied on every client follow-up, on top of the people the request already
   * reaches. For a shared mailbox that should see client traffic without being somebody's
   * account — the account holders are found from the request itself.
   */
  clientFollowUpCc: z
    .array(z.string().trim().toLowerCase().pipe(z.email("Enter valid email addresses.")))
    .max(10, "Ten addresses is plenty.")
    .default([]),
});

export type Settings = z.infer<typeof settingsSchema>;

/** Every setting, with its default where none has been saved. */
export async function getSettings(): Promise<Settings> {
  const rows = await Setting.find({ key: { $in: [CLIENT_FOLLOW_UP_CC] } }).lean();
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  return {
    clientFollowUpCc: Array.isArray(byKey.get(CLIENT_FOLLOW_UP_CC)) ? (byKey.get(CLIENT_FOLLOW_UP_CC) as string[]) : [],
  };
}

/** Just the addresses, for the callers that only need those. */
export async function clientFollowUpCc(): Promise<string[]> {
  return (await getSettings()).clientFollowUpCc;
}

export async function updateSettings(user: UserDoc, input: unknown) {
  const body = parse(settingsSchema, input);
  // Addresses are deduplicated: the same mailbox twice is one copy and a confusing list.
  const cc = [...new Set(body.clientFollowUpCc)];
  await Setting.findOneAndUpdate({ key: CLIENT_FOLLOW_UP_CC }, { value: cc }, { upsert: true });
  await logActivity({
    actor: user.id,
    entity: "Setting",
    entityId: CLIENT_FOLLOW_UP_CC,
    action: "updated",
    summary: cc.length
      ? `set the client follow-up copies to ${cc.join(", ")}`
      : "removed every standing copy on client follow-ups",
    link: "/admin/settings",
  });
  return { clientFollowUpCc: cc };
}
