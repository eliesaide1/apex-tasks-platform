import { Link } from "react-router";
import { Trash } from "lucide-react";
import { ROLE_LABELS, type Role } from "@/Shared/constants";
import { formatAge } from "@/Shared/format";
import { DeleteAdminUser } from "@/Shared/SharedService";
import type { AdminUser } from "@/Shared/Types";
import { useApiMutation } from "@/hooks/useApiMutation";
import { useMe } from "@/hooks/useAuth";
import { peopleKeys } from "@/hooks/usePeople";
import { AP_Avatar } from "./AP_Avatar";
import { AP_Badge } from "./AP_Badge";
import { AP_Card } from "./AP_Card";
import { AP_DeptCode } from "./AP_DeptCode";
import { confirmAction } from "@/Shared/SharedFunctions";

const roleTone = { ADMIN: "purple", MANAGER: "blue", MEMBER: "slate", CLIENT: "amber" } as const;

/** Accounts list for admins: role, status (active / temporary password / deactivated) and last sign-in. */
/**
 * Removing an account for good.
 *
 * Deliberately a second, quieter control beside Manage rather than a button of its own
 * weight: deactivating is the right answer almost every time, and this is for the
 * accounts that should never have existed. The confirmation names the person, because
 * "are you sure?" over a row you clicked by accident is not a question anybody reads.
 */
function DeleteButton({ user }: { user: AdminUser }) {
  const me = useMe();
  // Everything people-related is refreshed: the list, the directory, the chart and the
  // lookups all held this person a moment ago.
  const remove = useApiMutation(() => DeleteAdminUser(user.id), { invalidate: [[...peopleKeys.all], ["lookups"]] });
  if (user.id === me.id) return null;
  return (
    <button
      type="button"
      disabled={remove.isPending}
      onClick={() =>
        confirmAction({
          title: `Delete ${user.name}?`,
          message:
            "This removes the account from the platform for good. Their comments and the activity log stay.\n\nIf you only want to end their access, use Manage → Deactivate instead.",
          onConfirm: () => remove.mutate(undefined),
        })
      }
      className="rounded p-1 text-red-600 hover:bg-red-50 disabled:opacity-50"
      aria-label={`Delete ${user.name}`}
      title="Delete this account"
    >
      <Trash className="size-4" />
    </button>
  );
}

export function AP_AdminUsersTable({ users }: { users: AdminUser[] }) {
  return (
    <AP_Card className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th className="px-4 py-3">Person</th>
            <th className="px-4 py-3">Team</th>
            <th className="px-4 py-3">Role</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3">Last seen</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {users.map((u) => (
            <tr key={u.id} className={u.active ? "hover:bg-slate-50" : "bg-slate-50/60 text-slate-400"}>
              <td className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <AP_Avatar name={u.name} src={u.avatarUrl} size={32} className={u.active ? undefined : "opacity-50"} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-slate-800">{u.name}</span>
                    <span className="block truncate text-xs text-slate-500">
                      {u.title} · {u.email}
                    </span>
                  </span>
                </div>
              </td>
              <td className="px-4 py-3">
                {u.department ? (
                  <span className="inline-flex items-center gap-1.5">
                    {u.department.name} <AP_DeptCode departmentId={u.department.id} />
                  </span>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </td>
              <td className="px-4 py-3">
                <AP_Badge tone={roleTone[u.role as Role] ?? "slate"}>{ROLE_LABELS[u.role as Role] ?? u.role}</AP_Badge>
              </td>
              <td className="px-4 py-3">
                {!u.active ? (
                  <AP_Badge tone="red">Deactivated</AP_Badge>
                ) : u.mustChangePassword ? (
                  <AP_Badge tone="amber">Temporary password</AP_Badge>
                ) : (
                  <AP_Badge tone="green">Active</AP_Badge>
                )}
              </td>
              {/* When they were last doing something, not when they last typed a
                  password — a session lasts a fortnight, so the two are not the same
                  question. The sign-in is still there on hover. */}
              {/* Here now, or how long ago. The dot answers the question at a glance and
                  the time answers it properly; showing "2 min ago" for somebody who is
                  looking at the screen is the thing this replaced. */}
              <td
                className="px-4 py-3 text-xs"
                title={u.lastLoginAt ? `Last signed in ${formatAge(u.lastLoginAt)}` : "Has never signed in"}
              >
                {u.online ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                    <span className="relative flex size-2">
                      <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-70" />
                      <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                    </span>
                    Active now
                  </span>
                ) : (
                  <span className="text-slate-500">
                    {u.lastSeenAt ? formatAge(u.lastSeenAt) : u.lastLoginAt ? formatAge(u.lastLoginAt) : "Never"}
                  </span>
                )}
              </td>
              <td className="px-4 py-3">
                <div className="flex items-center justify-end gap-3">
                  <Link to={`/admin/users/${u.id}`} className="text-sm font-medium text-brand-700 hover:underline">
                    Manage
                  </Link>
                  <DeleteButton user={u} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </AP_Card>
  );
}
