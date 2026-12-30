// SharedService: the only place the frontend talks to the backend.
//
// Every endpoint has a function below. They all go through SharedService.ClientProxy,
// which sends the session cookie + CSRF header and, when the backend answers with an
// error, shows it in the app-wide alert (<AP_AlertHost />) and throws an ApiError so
// the caller stops (React Query marks the query/mutation as failed).
import type {
  AccountUser,
  Attachment,
  PhaseAction as PhaseActionName,
  PhaseName,
  ActivityRow,
  AdminUser,
  Announcement,
  AnnouncementInput,
  AvailabilityResponse,
  AvailabilityWindowInput,
  ChangePasswordRequest,
  CompletedReport,
  CreatedAccount,
  Dashboard,
  DeptRef,
  DirectoryPerson,
  LoginCredentials,
  ContentBoard,
  LeadBoard,
  Lookups,
  MeetingFormOptions,
  MeetingResponse,
  AttendanceReport,
  MyShifts,
  MyWeek,
  NotificationItem,
  OrgPerson,
  OrgDept,
  TreeRequest,
  ProfileResponse,
  ProjectRow,
  ClientRow,
  PortalRequest,
  Thread,
  RequestFile,
  Bug,
  FollowUpRecipients,
  PortalSettings,
  ProjectTeam,
  RequestResponse,
  ScheduleData,
  SessionUser,
  Team,
  TeamResponse,
  TeamsResponse,
  TaskTree,
  Workload,
} from "./Types";

const BASE_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export type AlertButton = { title: string; press?: () => void; variant?: "primary" | "secondary" | "danger" };
type AlertHandler = (message: string, buttons?: AlertButton[], title?: string) => void;
type SessionHandler = (reason: "expired" | "password-change") => void;

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Query = Record<string, string | number | boolean | null | undefined>;
type ProxyOptions = {
  query?: Query;
  /** Don't show the alert for this call (background polling, session checks). */
  silent?: boolean;
};

let setAlert: AlertHandler = () => {};
let onSession: SessionHandler = () => {};
let handlingExpiredSession = false;

/** Heading shown above the backend's message, by HTTP status (or error code). */
function alertTitle(status: number, code?: string) {
  if (code === "BAD_CREDENTIALS") return "Sign-in failed";
  if (status === 0) return "Connection problem";
  if (status === 400) return "Please check";
  if (status === 401) return "Not signed in";
  if (status === 403) return "Not allowed";
  if (status === 404) return "Not found";
  if (status === 409) return "Already exists";
  if (status === 413) return "Too large";
  if (status === 429) return "Too many attempts";
  if (status >= 500) return "Server error";
  return "Something went wrong";
}

export function withQuery(path: string, query?: Query) {
  if (!query) return path;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  const s = qs.toString();
  return s ? `${path}${path.includes("?") ? "&" : "?"}${s}` : path;
}

/** Absolute URL of an API path (for downloads such as the .ics calendar). */
export const apiUrl = (path: string) => `${BASE_URL}/api${path}`;

const SharedService = {
  /** <AP_AlertHost /> registers the function that opens the alert. */
  setAlertHandler(handler: AlertHandler) {
    setAlert = handler;
  },

  /** Called when the session expired (401) or a password change is required. */
  setSessionHandler(handler: SessionHandler) {
    onSession = handler;
  },

  showAlert(message: string, buttons?: AlertButton[], title?: string) {
    setAlert(message, buttons, title);
  },

  async ClientProxy<T>(endpoint: string, method: Method = "GET", data?: unknown, options: ProxyOptions = {}): Promise<T> {
    const isForm = typeof FormData !== "undefined" && data instanceof FormData;
    let res: Response;
    try {
      res = await fetch(`${BASE_URL}/api${withQuery(endpoint, options.query)}`, {
        method,
        credentials: "include",
        headers: {
          "X-Requested-With": "apex",
          ...(data !== undefined && !isForm ? { "Content-Type": "application/json" } : {}),
        },
        body: data === undefined ? undefined : isForm ? data : JSON.stringify(data),
      });
    } catch {
      const err = new ApiError(0, "Can't reach the server. Check your connection, or that the backend is running.");
      if (!options.silent) SharedService.showAlert(err.message, undefined, alertTitle(0));
      throw err;
    }

    if (res.status === 204) return undefined as T;
    const body = await res.json().catch(() => ({}));
    if (res.ok) return body as T;

    // The backend always answers errors with { error, code }. A 5xx without that shape
    // comes from a proxy/gateway in front of it: the backend itself is unreachable.
    if (!body.error && res.status >= 500) {
      const down = new ApiError(0, "Can't reach the server. Check your connection, or that the backend is running.");
      if (!options.silent) SharedService.showAlert(down.message, undefined, alertTitle(0));
      throw down;
    }
    const err = new ApiError(res.status, body.error ?? `Request failed (${res.status})`, body.code);
    const isAuthCall = endpoint.startsWith("/auth/");

    // Session expired: send the user back to sign in, once, with an explanation.
    if (res.status === 401 && !isAuthCall) {
      if (!handlingExpiredSession) {
        handlingExpiredSession = true;
        onSession("expired");
        SharedService.showAlert("Your session has expired. Please sign in again.", [
          { title: "OK", press: () => (handlingExpiredSession = false) },
        ]);
      }
      throw err;
    }
    // A temporary password must be changed first: the app redirects to /account.
    if (err.code === "PASSWORD_CHANGE_REQUIRED") {
      onSession("password-change");
      throw err;
    }

    if (!options.silent) SharedService.showAlert(err.message, undefined, alertTitle(res.status, err.code));
    throw err;
  },
};

export default SharedService;

const get = <T>(endpoint: string, options?: ProxyOptions) => SharedService.ClientProxy<T>(endpoint, "GET", undefined, options);
const post = <T>(endpoint: string, data: unknown = {}) => SharedService.ClientProxy<T>(endpoint, "POST", data);
const put = <T>(endpoint: string, data: unknown = {}) => SharedService.ClientProxy<T>(endpoint, "PUT", data);
const patch = <T>(endpoint: string, data: unknown = {}) => SharedService.ClientProxy<T>(endpoint, "PATCH", data);
const del = <T>(endpoint: string) => SharedService.ClientProxy<T>(endpoint, "DELETE");

type Body = Record<string, unknown>;
type Ok = { ok: true };

// ───────────────────────────── Login & account ─────────────────────────────

export const LoginService = (credentials: LoginCredentials) => post<{ user: SessionUser }>("/auth/login", credentials);

export const LogoutService = () => post<Ok>("/auth/logout");

/** The signed-in user, or null when signed out (no alert: being signed out is normal). */
export async function GetSessionUser() {
  try {
    return (await get<{ user: SessionUser }>("/auth/me", { silent: true })).user;
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return null;
    throw e;
  }
}

export const ChangePasswordService = (request: ChangePasswordRequest) => post<{ user: SessionUser }>("/auth/change-password", request);

// ───────────────────────────── Dashboard & common lists ─────────────────────────────

export const GetLookups = () => get<Lookups>("/lookups");

export const GetDashboard = () => get<Dashboard>("/dashboard");

export const GetWorkload = (week: string) => get<Workload>("/workload", { query: { week } });

export const GetActivity = (filters: { entity?: string; user?: string }) =>
  get<{ items: ActivityRow[]; entities: string[] }>("/activity", { query: filters });

// ───────────────────────────── Notifications ─────────────────────────────

/** Polled in the header every minute, so it never pops an alert. */
export const GetUnreadCount = async () => (await get<{ count: number }>("/notifications/unread-count", { silent: true })).count;

export const GetNotifications = async () => (await get<{ items: NotificationItem[] }>("/notifications")).items;

export const MarkNotificationRead = (id: string) => post<{ item: NotificationItem }>(`/notifications/${id}/read`);

export const MarkAllNotificationsRead = () => post<Ok>("/notifications/read-all");

// ───────────────────────────── Announcements ─────────────────────────────

export const GetAnnouncements = async () => (await get<{ items: Announcement[] }>("/announcements")).items;

export const CreateAnnouncement = (input: AnnouncementInput | Body) => post<{ item: Announcement }>("/announcements", input);

export const ToggleAnnouncementPin = (id: string) => post<{ item: Announcement }>(`/announcements/${id}/pin`);

export const DeleteAnnouncement = (id: string) => del<Ok>(`/announcements/${id}`);

// ───────────────────────────── Tasks ─────────────────────────────

export const GetTaskTree = (params: { person: string; show: string; project: string }) => get<TaskTree>("/tasks", { query: params });

export const GetRequest = (number: string | number) => get<RequestResponse>(`/tasks/${number}`);

export const CreateRequest = (request: Body) =>
  post<{ number: number; pending: boolean; tasks: { id: string; title: string }[] }>("/tasks", request);

export const UpdateRequest = (number: number, request: Body) => patch<Ok>(`/tasks/${number}`, request);

export const SetRequestStatus = (number: number | string, status: string) => post<Ok>(`/tasks/${number}/status`, { status });

export const DeleteRequest = (number: number) => del<Ok>(`/tasks/${number}`);

// ── Approval of new requests ──

/** Approve a request so it becomes real work. The author can never approve their own. */
export const ApproveRequest = (number: number) => post<Ok>(`/tasks/${number}/approve`);

/** Reject it. Nothing is deleted; it just never becomes work. */
export const RejectRequest = (number: number, note?: string) => post<Ok>(`/tasks/${number}/reject`, { note });

// ── Request phases (acceptance -> development analysis -> solution development) ──

/** Opens a phase for editing. Its fields and buttons stay disabled until then. */
export const ActivatePhase = (number: number, phase: PhaseName) => post<Ok>(`/tasks/${number}/phases/${phase}/activate`);

/** Saves a phase's fields without closing it. */
export const UpdatePhase = (number: number, phase: PhaseName, body: Body) => patch<Ok>(`/tasks/${number}/phases/${phase}`, body);

/** Closes a phase: accept | finalize | launch-qa | cancel. */
export const PhaseAction = (number: number, phase: PhaseName, action: PhaseActionName) =>
  post<Ok>(`/tasks/${number}/phases/${phase}/${action}`);

/** Naming departments raises one task per department; `tasks` lists every one created. */
export const AddTask = (number: number, task: Body) =>
  post<{ id: string; tasks: { id: string; title: string }[]; pending: boolean }>(`/tasks/${number}/tasks`, task);

export const UpdateTask = (id: string, task: Body) => patch<Ok>(`/task-items/${id}`, task);

export const SetTaskStatus = (id: string, status: string) => post<Ok>(`/task-items/${id}/status`, { status });

export const DeleteTask = (id: string) => del<Ok>(`/task-items/${id}`);

/** Approve a task raised for someone else, so it is posted to its assignee. */
export const ApproveTask = (id: string) => post<Ok>(`/task-items/${id}/approve`);

export const RejectTask = (id: string, note?: string) => post<Ok>(`/task-items/${id}/reject`, { note });

// ── Task attachments ──
//
// Uploads go straight from the browser to object storage with a presigned PUT, so a big
// PDF never passes through the API. Three steps: ask, upload, confirm.

type Presigned = { uploadUrl: string; key: string; contentType: string; expiresIn: number };

/**
 * Upload one file to whatever owns it. `onProgress` gets 0..1 so the caller can show a bar.
 *
 * `base` is the thing's own path — a task, or a message in a request's correspondence,
 * which a client reaches under /client. The three steps are identical either way, so they
 * are written once rather than copied per owner and drifting.
 */
async function uploadTo(base: string, file: File, onProgress?: (fraction: number) => void): Promise<Attachment> {
  const contentType = file.type || "application/octet-stream";
  const slot = await post<Presigned>(`${base}/attachments/presign`, {
    filename: file.name,
    contentType,
    size: file.size,
  });

  // XHR rather than fetch: it reports upload progress, which fetch still cannot.
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", slot.uploadUrl, true);
    xhr.setRequestHeader("Content-Type", slot.contentType);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new ApiError(xhr.status, "The file couldn't be uploaded. Please try again."));
    xhr.onerror = () => reject(new ApiError(0, "The file couldn't be uploaded. Check your connection."));
    xhr.send(file);
  }).catch((e: ApiError) => {
    SharedService.showAlert(e.message, undefined, "Upload failed");
    throw e;
  });

  onProgress?.(1);
  return post<Attachment>(`${base}/attachments`, { key: slot.key, filename: file.name });
}

export const UploadAttachment = (taskId: string, file: File, onProgress?: (fraction: number) => void) =>
  uploadTo(`/task-items/${taskId}`, file, onProgress);

/** Opening this URL redirects to a short-lived storage link. */
export const AttachmentUrl = (taskId: string, fileId: string) => apiUrl(`/task-items/${taskId}/attachments/${fileId}`);

export const DeleteAttachment = (taskId: string, fileId: string) => del<Ok>(`/task-items/${taskId}/attachments/${fileId}`);

// ── Files on a message. Staff reach them directly; a client only inside their portal. ──
export const UploadMessageFile = (messageId: string, file: File, onProgress?: (fraction: number) => void) =>
  uploadTo(`/messages/${messageId}`, file, onProgress);
export const MessageFileUrl = (messageId: string, fileId: string) => apiUrl(`/messages/${messageId}/attachments/${fileId}`);

export const UploadClientMessageFile = (messageId: string, file: File, onProgress?: (fraction: number) => void) =>
  uploadTo(`/client/messages/${messageId}`, file, onProgress);
export const ClientMessageFileUrl = (messageId: string, fileId: string) => apiUrl(`/client/messages/${messageId}/attachments/${fileId}`);

/** Hand a task to someone on the project's team (admins and the request's owner). */
export const AssignTask = (id: string, assignees: string[]) => post<Ok>(`/task-items/${id}/assign`, { assignees });

/** `mentions` names who to email — ids, not names parsed out of the text. */
export const AddComment = (number: number, body: string, mentions?: { users: string[]; departments: string[] }) =>
  post<Ok>(`/tasks/${number}/comments`, { body, mentions });

export const GetMyWeek = (user: string, week: string) => get<MyWeek>("/my-week", { query: { user, week } });

// ───────────────────────────── Projects ─────────────────────────────

/** The project's department manager (who owns its requests) and the people its tasks may go to. */
export const GetProjectTeam = (projectId: string) => get<ProjectTeam>(`/projects/${projectId}/team`);

export const GetProjects = async () => (await get<{ projects: ProjectRow[] }>("/projects")).projects;

export const CreateProject = (project: Body) => post<unknown>("/projects", project);

export const UpdateProject = (id: string, project: Body) => patch<unknown>(`/projects/${id}`, project);

export const DeleteProject = (id: string) => del<Ok>(`/projects/${id}`);

// ── Clients (admin) ──
export const GetClients = async () => await get<{ clients: ClientRow[]; unassigned: number }>("/clients");
export const CreateClient = (client: Body) => post<unknown>("/clients", client);
export const UpdateClient = (id: string, client: Body) => patch<unknown>(`/clients/${id}`, client);
export const DeleteClient = (id: string) => del<Ok>(`/clients/${id}`);

// ── The client's own portal. The only endpoints a client account may call. ──
export const GetMyRequests = async () => (await get<{ requests: PortalRequest[] }>("/client/requests")).requests;
export const CreateMyRequest = (body: Body) => post<{ number: number }>("/client/requests", body);
// ── Portal settings (admins) ──
export const GetSettings = () => get<PortalSettings>("/admin/settings");
export const UpdateSettings = (settings: Body) => patch<PortalSettings>("/admin/settings", settings);

// ── Files on a bug, and on a request itself ──
export const UploadBugFile = (bugId: string, file: File, onProgress?: (fraction: number) => void) =>
  uploadTo(`/bugs/${bugId}`, file, onProgress);
export const BugFileUrl = (bugId: string, fileId: string) => apiUrl(`/bugs/${bugId}/attachments/${fileId}`);
export const DeleteBugFile = (bugId: string, fileId: string) => del<Ok>(`/bugs/${bugId}/attachments/${fileId}`);

export const UploadRequestFile = (number: number, file: File, onProgress?: (fraction: number) => void) =>
  uploadTo(`/tasks/${number}`, file, onProgress);
export const RequestFileUrl = (number: number, fileId: string) => apiUrl(`/tasks/${number}/attachments/${fileId}`);
export const UploadClientRequestFile = (number: number, file: File, onProgress?: (fraction: number) => void) =>
  uploadTo(`/client/requests/${number}`, file, onProgress);
export const ClientRequestFileUrl = (number: number, fileId: string) => apiUrl(`/client/requests/${number}/attachments/${fileId}`);

// ── Delivered work waiting to be tested (admins) ──
/** What is waiting behind the sidebar links. */
// ── Punching in and out ──
export const GetMyShifts = (week?: string | null) => get<MyShifts>(`/shifts/me${week ? `?week=${week}` : ""}`);
export const CheckIn = () => post<MyShifts>("/shifts/check-in", {});
export const CheckOut = () => post<MyShifts>("/shifts/check-out", {});
export const CorrectShift = (id: string, endedAt: string) => patch<MyShifts>(`/shifts/${id}`, { endedAt });

/** Who was in and when (admins). `attendanceFileUrl` is a plain download link. */
export const GetAttendance = (query: { from?: string; to?: string; user?: string }) =>
  get<AttendanceReport>(`/shifts/report${attendanceQuery(query)}`);
export const attendanceFileUrl = (query: { from?: string; to?: string; user?: string }) =>
  `/api/shifts/report.xlsx${attendanceQuery(query)}`;

function attendanceQuery({ from, to, user }: { from?: string; to?: string; user?: string }) {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (user) params.set("user", user);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export const GetCounters = () => get<{ tasks: number; delivered: number }>("/counters");

export const GetApprovals = () => get<{ requests: TreeRequest[] }>("/delivered");
export const SignOffRequest = (number: number) => post<Ok>(`/tasks/${number}/sign-off`, {});
export const ReopenRequest = (number: number) => post<Ok>(`/tasks/${number}/reopen`, {});

// ── Bugs on a request ──
export const GetBugs = (number: number, query: Record<string, string> = {}) =>
  get<{ bugs: Bug[]; open: number }>(`/tasks/${number}/bugs`, { query });
export const CreateBug = (number: number, bug: Body) => post<{ id: string; number: number }>(`/tasks/${number}/bugs`, bug);
export const UpdateBug = (id: string, bug: Body) => patch<Ok>(`/bugs/${id}`, bug);
export const DeleteBug = (id: string) => del<Ok>(`/bugs/${id}`);

// ── A request's correspondence. Same shape both sides; the path differs with who asks. ──
export const GetThread = (number: number, skip = 0, limit = 20) =>
  get<Thread>(`/tasks/${number}/thread`, { query: { skip: String(skip), limit: String(limit) } });
export const GetRequestFiles = (number: number) => get<{ files: RequestFile[] }>(`/tasks/${number}/files`);
export const GetClientThread = (number: number, skip = 0, limit = 20) =>
  get<Thread>(`/client/requests/${number}/thread`, { query: { skip: String(skip), limit: String(limit) } });
export const GetClientRequestFiles = (number: number) => get<{ files: RequestFile[] }>(`/client/requests/${number}/files`);

export const GetFollowUpRecipients = (number: number) => get<FollowUpRecipients>(`/client/requests/${number}/recipients`);
export const SendFollowUp = (number: number, message: string, reminder = false) =>
  post<{ ok: true; sentTo: number; messageId: string }>(`/client/requests/${number}/follow-up`, { message, reminder });
/** Staff answering the client from the request. */
export const ReplyToClient = (number: number, message: string) =>
  post<{ ok: true; sentTo: number; messageId: string }>(`/tasks/${number}/reply-client`, { message });

// ───────────────────────────── People & org chart ─────────────────────────────

export const GetDirectory = () => get<{ people: DirectoryPerson[]; departments: DeptRef[] }>("/people");

export const GetOrgChart = () => get<{ people: OrgPerson[]; departments: OrgDept[] }>("/org-chart");

export const GetProfile = (id: string) => get<ProfileResponse>(`/people/${id}`);

export const UpdateProfile = (id: string, profile: Body) => patch<unknown>(`/people/${id}`, profile);

// ───────────────────────────── Teams ─────────────────────────────

export const GetTeams = () => get<TeamsResponse>("/teams");

export const GetTeam = (id: string) => get<TeamResponse>(`/teams/${id}`);

export const CreateTeam = (team: Body) => post<{ team: Team }>("/teams", team);

export const UpdateTeam = (id: string, team: Body) => patch<{ team: Team }>(`/teams/${id}`, team);

export const DeleteTeam = (id: string) => del<Ok>(`/teams/${id}`);

export const AddTeamMember = (teamId: string, userId: string) => post<unknown>(`/teams/${teamId}/members`, { userId });

export const RemoveTeamMember = (teamId: string, userId: string) => del<unknown>(`/teams/${teamId}/members/${userId}`);

// ───────────────────────────── User accounts (admins) ─────────────────────────────

// ── Arranging the org chart (admins) ──
export const SetOrgManager = (id: string, manager: string | null) => patch<Ok>(`/admin/org-chart/${id}`, { manager });
export const SetOrgOrder = (ids: string[]) => patch<Ok>("/admin/org-chart/order", { ids });

export const GetAdminUsers = () => get<{ users: AdminUser[] }>("/admin/users");

export const GetAdminUser = (id: string) => get<{ user: AccountUser }>(`/admin/users/${id}`);

/** Removes the account for good. Refused while the person still holds work. */
export const DeleteAdminUser = (id: string) => del<{ name: string }>(`/admin/users/${id}`);

export const CreateAdminUser = (account: Body) => post<CreatedAccount>("/admin/users", account);

export const UpdateAdminUser = (id: string, account: Body) => patch<unknown>(`/admin/users/${id}`, account);

export const ResetUserPassword = (id: string) => post<{ email: string; tempPassword: string }>(`/admin/users/${id}/reset-password`);

export const SetUserActive = (id: string, active: boolean) => post<{ message: string }>(`/admin/users/${id}/active`, { active });

// ───────────────────────────── Schedule ─────────────────────────────

export const GetSchedule = (week: string, tz: string) => get<ScheduleData>("/schedule", { query: { week, tz } });

export const GetMeetingFormOptions = () => get<MeetingFormOptions>("/meetings-form-options");

export const GetMeeting = (id: string) => get<MeetingResponse>(`/meetings/${id}`);

export const CreateMeeting = (meeting: Body) => post<{ id: string }>("/meetings", meeting);

export const UpdateMeeting = (id: string, meeting: Body) => put<{ id: string }>(`/meetings/${id}`, meeting);

export const DeleteMeeting = (id: string) => del<Ok>(`/meetings/${id}`);

export const RsvpMeeting = (id: string, status: string) => post<{ status: string }>(`/meetings/${id}/rsvp`, { status });

export const GetAvailability = (userId: string) => get<AvailabilityResponse>(`/availability/${userId}`);

export const SaveAvailability = (userId: string, windows: AvailabilityWindowInput[]) => put<Ok>(`/availability/${userId}`, { windows });

/** Download link for the signed-in user's meetings as an .ics calendar file. */
export const ScheduleCalendarUrl = () => apiUrl("/schedule/ics");

// ───────────────────────────── Reports (admins) ─────────────────────────────

/** Tasks completed between two calendar days (inclusive), in the viewer's time zone. */
// ── Sales pipeline ──

export const GetLeads = (params: { stage?: string; owner?: string; search?: string }) =>
  get<LeadBoard>("/leads", { query: params });

export const CreateLead = (lead: Body) => post<{ id: string }>("/leads", lead);

export const UpdateLead = (id: string, lead: Body) => patch<Ok>(`/leads/${id}`, lead);

/** The tick: move a prospect along the pipeline. */
export const SetLeadStage = (id: string, stage: string) => post<Ok>(`/leads/${id}/stage`, { stage });

export const DeleteLead = (id: string) => del<Ok>(`/leads/${id}`);

// ── Marketing content ──

export const GetContent = (params: { platform?: string; status?: string; owner?: string }) =>
  get<ContentBoard>("/content", { query: params });

export const CreateContent = (body: Body) => post<{ id: string }>("/content", body);

export const UpdateContent = (id: string, body: Body) => patch<Ok>(`/content/${id}`, body);

export const SetContentStatus = (id: string, status: string) => post<Ok>(`/content/${id}/status`, { status });

export const DeleteContent = (id: string) => del<Ok>(`/content/${id}`);

export const GetCompletedReport = (from: string, to: string) => get<CompletedReport>("/reports/completed", { query: { from, to } });
