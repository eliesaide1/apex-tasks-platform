// Every screen of the app and its URL. Screens live in src/screens/<name>-screen/ and are
// loaded on demand.
import type { ComponentType } from "react";
import { createBrowserRouter } from "react-router";
import { AP_RequireAuth } from "@/components/AP_RequireAuth";
import { AP_RequireRole } from "@/components/AP_RequireRole";
import { AP_AppLayout } from "@/components/AP_AppLayout";
import LoginScreen from "@/screens/login-screen/login-screen";
import { ForbiddenScreen, NotFoundScreen, RouteErrorScreen } from "@/screens/error-screen/error-screen";

const screen = (load: () => Promise<{ default: ComponentType }>) => async () => ({ Component: (await load()).default });

export const router = createBrowserRouter([
  { path: "/login", Component: LoginScreen },
  {
    Component: AP_RequireAuth,
    errorElement: <RouteErrorScreen />,
    children: [
      {
        Component: AP_AppLayout,
        errorElement: <RouteErrorScreen />,
        children: [
          { path: "account", lazy: screen(() => import("@/screens/account-screen/account-screen")) },
          // The client portal. Everything else redirects here for a client account.
          { path: "portal", lazy: screen(() => import("@/screens/client-portal-screen/client-portal-screen")) },
          { path: "forbidden", Component: ForbiddenScreen },

          // Dashboard & team-wide
          { index: true, lazy: screen(() => import("@/screens/dashboard-screen/dashboard-screen")) },
          { path: "notifications", lazy: screen(() => import("@/screens/notifications-screen/notifications-screen")) },
          { path: "announcements", lazy: screen(() => import("@/screens/announcements-screen/announcements-screen")) },
          { path: "workload", lazy: screen(() => import("@/screens/workload-screen/workload-screen")) },
          // Everyone sees what they finished; the admins see everyone's.
          { path: "done", lazy: screen(() => import("@/screens/done-report-screen/done-report-screen")) },

          // Tasks
          { path: "tasks", lazy: screen(() => import("@/screens/tasks-screen/tasks-screen")) },
          // Sales pipeline. Open to everyone; the server shows admins the whole board and
          // everyone else only the prospects in their own name.
          { path: "leads", lazy: screen(() => import("@/screens/leads-screen/leads-screen")) },
          // Marketing content calendar, one row per platform. Same visibility rule.
          { path: "content", lazy: screen(() => import("@/screens/content-screen/content-screen")) },
          { path: "tasks/:number", lazy: screen(() => import("@/screens/request-screen/request-screen")) },
          { path: "my-week", lazy: screen(() => import("@/screens/my-week-screen/my-week-screen")) },

          // People
          { path: "org-chart", lazy: screen(() => import("@/screens/org-chart-screen/org-chart-screen")) },
          { path: "people", lazy: screen(() => import("@/screens/directory-screen/directory-screen")) },
          { path: "people/:id", lazy: screen(() => import("@/screens/profile-screen/profile-screen")) },
          // Self or manager: checked inside the screen.
          { path: "people/:id/edit", lazy: screen(() => import("@/screens/profile-edit-screen/profile-edit-screen")) },
          { path: "teams", lazy: screen(() => import("@/screens/teams-screen/teams-screen")) },
          { path: "teams/:id", lazy: screen(() => import("@/screens/team-screen/team-screen")) },

          // Schedule
          { path: "schedule", lazy: screen(() => import("@/screens/schedule-screen/schedule-screen")) },
          { path: "schedule/availability", lazy: screen(() => import("@/screens/availability-screen/availability-screen")) },

          // Managers
          {
            element: <AP_RequireRole gate="manager" />,
            children: [
              { path: "teams/new", lazy: screen(() => import("@/screens/team-form-screen/team-form-screen")) },
              { path: "teams/:id/edit", lazy: screen(() => import("@/screens/team-form-screen/team-form-screen")) },
            ],
          },

          // Anyone may raise a request — that is what the approval step is for. Editing
          // and deleting it stay admin-only, enforced on the server.
          { path: "tasks/new", lazy: screen(() => import("@/screens/new-request-screen/new-request-screen")) },

          // Anyone on staff may book a meeting; the server lets only whoever called one
          // change it, so the edit screen refuses to open somebody else's.
          { path: "schedule/meetings/new", lazy: screen(() => import("@/screens/meeting-new-screen/meeting-new-screen")) },
          { path: "schedule/meetings/:id", lazy: screen(() => import("@/screens/meeting-edit-screen/meeting-edit-screen")) },

          // Admins (Gabriel and Elie)
          {
            element: <AP_RequireRole gate="admin" />,
            children: [
              { path: "admin/projects", lazy: screen(() => import("@/screens/projects-screen/projects-screen")) },
              // Clients are commercial, so the list is the CEO's and the CTO's. Everyone
              // still sees which client a request is for, wherever requests are shown.
              { path: "admin/clients", lazy: screen(() => import("@/screens/clients-screen/clients-screen")) },
              // Delivered work waiting to be tested, before it counts as finished.
              { path: "admin/approvals", lazy: screen(() => import("@/screens/approvals-screen/approvals-screen")) },
              { path: "admin/users", lazy: screen(() => import("@/screens/admin-users-screen/admin-users-screen")) },
              // Who was in and when, with the spreadsheet of it.
              { path: "admin/attendance", lazy: screen(() => import("@/screens/attendance-screen/attendance-screen")) },
              { path: "admin/users/new", lazy: screen(() => import("@/screens/admin-user-new-screen/admin-user-new-screen")) },
              { path: "admin/users/:id", lazy: screen(() => import("@/screens/admin-user-screen/admin-user-screen")) },
              { path: "admin/activity", lazy: screen(() => import("@/screens/activity-screen/activity-screen")) },
              { path: "admin/settings", lazy: screen(() => import("@/screens/settings-screen/settings-screen")) },
            ],
          },

          { path: "*", Component: NotFoundScreen },
        ],
      },
    ],
  },
]);
