import { Meeting, Request, Task, User, type UserDoc, STAFF } from "../../Model";
import { canSeeAllTasks } from "../Common/permissions";
import { addDays, weekStartMonday } from "../Shared/time";
import { parseDateInput } from "../Shared/format";
import { weekMinutesByUser } from "../Schedule/ShiftService";

// Mirrors "Weekly capacity after scheduled meetings" from the schedule PDF, but live:
// capacity − meetings − planned task estimates for the selected week.
export async function getWorkload(user: UserDoc, week: string | null) {
  const parsed = parseDateInput(week);
  const weekStart = parsed ? weekStartMonday(parsed, "UTC") : weekStartMonday(new Date(), user.timezone);
  const weekEnd = addDays(weekStart, 7);

  // What the week was planned to hold, beside what it actually took: capacity is a
  // declaration, and the clock is what happened.
  const [worked, people, meetings, tasks] = await Promise.all([
    weekMinutesByUser(user, weekStart),
    // Without full task access, people only see their own workload.
    User.find(canSeeAllTasks(user) ? { active: true, ...STAFF } : { _id: user._id }).populate("department", "name color order").select("name title avatarUrl weeklyCapacityMins department").lean(),
    Meeting.find({
      $or: [
        { recurrence: "WEEKLY", $and: [{ $or: [{ validFrom: null }, { validFrom: { $lt: weekEnd } }] }, { $or: [{ validUntil: null }, { validUntil: { $gte: weekStart } }] }] },
        { recurrence: "ONCE", date: { $gte: weekStart, $lt: weekEnd } },
      ],
    })
      .select("startMinute endMinute attendees")
      .lean(),
    Task.find({
      // Tasks under a request still awaiting approval are not committed work yet.
      request: { $in: await Request.distinct("_id", { "approval.status": "APPROVED" }) },
      "approval.status": "APPROVED", // unposted tasks count towards nobody's capacity
      assignees: { $ne: [] },
      $or: [{ plannedWeek: { $gte: weekStart, $lt: weekEnd } }, { plannedWeek: null, dueDate: { $gte: weekStart, $lt: weekEnd } }],
    })
      .select("assignees estimateMins status")
      .lean(),
  ]);

  const rows = people
    .map((p) => {
      const id = String(p._id);
      const meetingMins = meetings
        .filter((m) => m.attendees.some((a) => String(a.user) === id && a.status !== "DECLINED"))
        .reduce((s, m) => s + (m.endMinute - m.startMinute), 0);
      const mine = tasks.filter((t) => (t.assignees ?? []).some((a) => String(a) === id));
      // An estimate is for the task, not for each person on it: three people on six hours
      // is two hours of everybody's week, not six of each. Split evenly, because the
      // platform is not told who is doing which part of it.
      const share = (t: (typeof tasks)[number]) => (t.estimateMins ?? 0) / Math.max((t.assignees ?? []).length, 1);
      const plannedMins = Math.round(mine.reduce((s, t) => s + share(t), 0));
      const doneMins = Math.round(mine.filter((t) => t.status === "DONE").reduce((s, t) => s + share(t), 0));
      const dept = p.department as unknown as { name: string; color: string; order: number } | null;
      return {
        id,
        name: p.name,
        title: p.title,
        avatarUrl: p.avatarUrl ?? null,
        department: dept ? { name: dept.name, color: dept.color } : null,
        deptOrder: dept?.order ?? 99,
        capacityMins: p.weeklyCapacityMins ?? 0,
        workedMins: worked.get(id) ?? 0,
        meetingMins,
        plannedMins,
        doneMins,
        unestimated: mine.filter((t) => !t.estimateMins).length,
        remainingMins: (p.weeklyCapacityMins ?? 0) - meetingMins - plannedMins,
      };
    })
    .sort((a, b) => a.deptOrder - b.deptOrder || a.name.localeCompare(b.name));

  return { weekStart, rows };
}
