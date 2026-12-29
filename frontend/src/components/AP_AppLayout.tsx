import { Link, Navigate, Outlet, ScrollRestoration, useLocation } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { GetCounters, GetUnreadCount } from "@/Shared/SharedService";
import { CLIENT_NAV, NAV, inFunction, type NavAccess } from "@/Shared/Navigation";
import { zoneLabel } from "@/Shared/time";
import { allowed, useMe } from "@/hooks/useAuth";
import { useLookups } from "@/hooks/useLookups";
import { AP_BackButton } from "./AP_BackButton";
import { AP_Punch } from "./AP_Punch";
import { AP_Sidebar } from "./AP_Sidebar";
import { AP_UserMenu } from "./AP_UserMenu";

/** Signed-in page frame: sidebar, top bar (back, time zone, notifications, user menu) and the screen. */
export function AP_AppLayout() {
  const user = useMe();
  const location = useLocation();
  // A client account reaches its own portal and nothing else, which includes the things
  // the frame itself asks for. Both of these are staff endpoints: left on, the first
  // thing a client saw after signing in was the refusal, over their own requests.
  const isClient = user.permissions.isClient;
  const { data: unread = 0 } = useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: GetUnreadCount,
    refetchInterval: 60_000,
    // The API refuses everything until a temporary password is changed, and refuses this
    // one to clients always.
    enabled: !user.mustChangePassword && !isClient,
  });

  // The department's name, resolved from the lookups the app already loads, so gating the
  // function-specific boards needs nothing extra from the session.
  const { departments } = useLookups({ enabled: !isClient });

  // Counted on the same timer as the unread badge: both answer "is there anything for
  // me?", and a number that only updates on a reload stops being worth reading.
  const { data: counts } = useQuery({
    queryKey: ["counters"],
    queryFn: GetCounters,
    refetchInterval: 60_000,
    enabled: !user.mustChangePassword && !isClient,
  });
  const myDepartment = departments.find((d) => d.id === user.department)?.name ?? null;

  const canSee = (access: NavAccess) => {
    if (access === "all") return true;
    // The admins are watching the whole company, so both boards stay visible to them.
    if (access === "sales" || access === "marketing") return user.permissions.isAdmin || inFunction(myDepartment, access);
    return allowed(user, access);
  };

  const sections = isClient
    ? CLIENT_NAV
    : NAV.map((s) => ({ ...s, items: s.items.filter((i) => canSee(i.access)) })).filter((s) => s.items.length > 0);

  // A client typing another URL lands back in their portal rather than on a screen that
  // renders empty and then fails its first request. The server refuses them regardless —
  // this is so the refusal is never what they see.
  const clientElsewhere = isClient && !location.pathname.startsWith("/portal") && location.pathname !== "/account";

  if (clientElsewhere) return <Navigate to="/portal" replace />;

  return (
    <div className="min-h-screen">
      {/* Going back returns to the same scroll position (e.g. the day you were looking at). */}
      <ScrollRestoration getKey={(location) => location.pathname + location.search} />
      <AP_Sidebar
        sections={sections}
        counts={{ "/tasks": counts?.tasks ?? 0, "/admin/approvals": counts?.delivered ?? 0 }}
      />
      <div className="print-full lg:pl-64">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-end gap-1.5 border-b border-slate-200 bg-white/90 px-3 backdrop-blur sm:gap-3 sm:px-6">
          <div className="mr-auto ml-10 flex min-w-0 shrink items-center gap-3 lg:ml-0">
            <AP_BackButton />
            <span className="hidden truncate text-xs text-slate-500 md:block">Your time zone: {zoneLabel(user.timezone)}</span>
          </div>
          {/* A client has no shift to be on, and nothing here to clock against. */}
          {!isClient && <AP_Punch />}
          {!isClient && (
            <Link
              to="/notifications"
              className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}
            >
              <Bell className="size-5" />
              {unread > 0 && (
                <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] leading-4 font-bold text-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Link>
          )}
          <AP_UserMenu />
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
