// Single source of truth for the sidebar. `access` hides items the user cannot open.
//
// "sales" and "marketing" hide a board from the function it does not belong to: sales has
// no use for the content calendar and marketing has none for the prospect list. The
// admins see both, since they are watching the whole company.
//
// This is tidying, not a permission: both boards already return only what belongs to the
// person asking, so a hidden item exposes nothing even if somebody types the URL.
export type NavAccess = "all" | "manager" | "admin" | "sales" | "marketing";

export type NavItem = { href: string; label: string; icon: string; access: NavAccess };
export type NavSection = { title: string; items: NavItem[] };

/**
 * Whether a department counts as sales or as marketing.
 *
 * Matched on the department's *name*, because departments are created in the app rather
 * than shipped in code, and loosely, so renaming "Marketing" to "Marketing & Content"
 * does not silently hide the board from the people who need it.
 */
export function inFunction(departmentName: string | null | undefined, access: "sales" | "marketing") {
  const n = (departmentName ?? "").toLowerCase();
  if (!n) return false;
  return access === "sales" ? n.includes("sales") : n.includes("marketing") || n.includes("content");
}

/**
 * What a client account sees. A separate list rather than `access: "client"` entries in
 * NAV, because a client is not a member of staff with fewer items — they are somewhere
 * else entirely, and a filter would quietly show them anything added to NAV later.
 */
export const CLIENT_NAV: NavSection[] = [
  {
    title: "My work with Apex",
    items: [{ href: "/portal", label: "My requests", icon: "ListTree", access: "all" }],
  },
];

export const NAV: NavSection[] = [
  {
    title: "Work",
    items: [
      { href: "/", label: "Dashboard", icon: "LayoutDashboard", access: "all" },
      { href: "/my-week", label: "My week", icon: "CalendarCheck", access: "all" },
      { href: "/tasks", label: "Tasks", icon: "ListTree", access: "all" },
      { href: "/leads", label: "Sales", icon: "Target", access: "sales" },
      { href: "/content", label: "Content", icon: "Clapperboard", access: "marketing" },
      { href: "/workload", label: "Workload", icon: "Gauge", access: "all" },
      { href: "/done", label: "Done", icon: "ClipboardCheck", access: "all" },
    ],
  },
  {
    title: "Team",
    items: [
      { href: "/org-chart", label: "Org chart", icon: "Network", access: "all" },
      { href: "/people", label: "Directory", icon: "Contact", access: "all" },
      { href: "/teams", label: "Teams", icon: "UsersRound", access: "all" },
      { href: "/schedule", label: "Schedule", icon: "CalendarClock", access: "all" },
      { href: "/announcements", label: "Announcements", icon: "Megaphone", access: "all" },
    ],
  },
  {
    title: "Admin",
    items: [
      { href: "/admin/approvals", label: "Approval tasks", icon: "ClipboardCheck", access: "admin" },
      { href: "/admin/users", label: "Users & access", icon: "ShieldCheck", access: "admin" },
      { href: "/admin/attendance", label: "Attendance", icon: "Clock", access: "admin" },
      { href: "/admin/clients", label: "Clients", icon: "Building2", access: "admin" },
      { href: "/admin/projects", label: "Projects", icon: "FolderKanban", access: "admin" },
      { href: "/admin/activity", label: "Activity log", icon: "History", access: "admin" },
      { href: "/admin/settings", label: "Settings", icon: "Settings2", access: "admin" },
    ],
  },
];
