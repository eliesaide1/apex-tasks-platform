// Shapes of the data the backend sends and receives. One place for every API type.

// ───────────────────────────── Auth ─────────────────────────────

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  title: string;
  role: "ADMIN" | "MANAGER" | "MEMBER" | "CLIENT";
  avatarUrl: string | null;
  timezone: string;
  mustChangePassword: boolean;
  /** May approve other people's new requests. */
  canApproveRequests: boolean;
  /** Own requests open straight away, with no approval step. */
  skipsRequestApproval: boolean;
  /** May approve tasks raised for other people. */
  canApproveTasks: boolean;
  /** Own tasks post straight away. */
  skipsTaskApproval: boolean;
  department: string | null;
  /** Set only on a client account: the client they sign in for. */
  client: string | null;
  permissions: { isAdmin: boolean; isManager: boolean; isClient: boolean; canSeeAllTasks: boolean; canManageTasks: boolean };
};

/** One of the client's own requests, as their portal shows it. */
export type PortalRequest = {
  number: number;
  title: string;
  description: string | null;
  stage: string;
  /** PENDING while Apex has not accepted it yet; APPROVED once it is real work. */
  approval: string;
  status: string;
  priority: string;
  dueDate: string | null;
  createdAt: string;
  closedAt: string | null;
  tasksDone: number;
  tasksTotal: number;
  /** A summary of the correspondence. The thread itself is fetched when it is opened. */
  messageCount: number;
  fileCount: number;
  lastMessage: { kind: MessageKind; author: string; createdAt: string } | null;
};

/** Where a follow-up will go, shown to the client before they write it. */
export type FollowUpRecipients = {
  from: { name: string; email: string };
  to: { name: string; email: string }[];
  cc: { name: string; email: string }[];
  bcc: { name: string; email: string }[];
};

/** Portal settings an admin can change without a deploy. */
export type PortalSettings = {
  clientFollowUpTo: string[];
  clientFollowUpCc: string[];
  clientFollowUpBcc: string[];
  /** Which task statuses email the admins when somebody moves a task into them. */
  taskStatusEmails: string[];
};

export type LoginCredentials = { email: string; password: string };
export type ChangePasswordRequest = { current: string; next: string; confirm: string };

// ───────────────────────────── Lookups ─────────────────────────────

export type LookupUser = {
  id: string;
  name: string;
  title: string;
  avatarUrl?: string | null;
  timezone: string;
  department: string | null;
  manager: string | null;
  role: string;
  weeklyCapacityMins: number;
};
export type LookupDepartment = { id: string; name: string; color: string; lead: string | null; order: number };
export type LookupProject = { id: string; code: string; name: string; color: string; archived: boolean; department: string | null };
export type LookupClient = { id: string; name: string; color: string; archived: boolean };
export type Lookups = { users: LookupUser[]; departments: LookupDepartment[]; projects: LookupProject[]; clients: LookupClient[] };

// ───────────────────────────── Dashboard, activity, notifications ─────────────────────────────

export type ActivityRow = {
  id: string;
  summary: string;
  link: string | null;
  entity: string;
  createdAt: string;
  actor: { name: string; avatarUrl: string | null } | null;
};

export type Dashboard = {
  stats: { open: number; dueThisWeek: number; overdue: number; blocked: number };
  tasks: {
    id: string;
    title: string;
    status: string;
    dueDate: string | null;
    request: { number: number; title: string; priority: string; project: { code: string; color: string } };
  }[];
  meetings: { id: string; title: string; start: string; time: string; day: string; attendees: { id: string; name: string; avatarUrl: string | null }[] }[];
  announcements: { id: string; title: string; body: string; pinned: boolean; createdAt: string; author: string | null }[];
  activity: ActivityRow[];
  team: { id: string; name: string; title: string; avatarUrl: string | null; open: number; overdue: number; blocked: number }[];
};

export type NotificationItem = { id: string; title: string; body?: string; link?: string; read: boolean; createdAt: string };

export type Announcement = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  author: { name: string; avatarUrl?: string | null } | null;
};
export type AnnouncementInput = { title: string; body: string; pinned?: boolean; notifyAll?: boolean };

export type WorkloadRow = {
  id: string;
  name: string;
  title: string;
  avatarUrl: string | null;
  capacityMins: number;
  /** Hours actually clocked this week, from check in to check out. */
  workedMins: number;
  meetingMins: number;
  plannedMins: number;
  doneMins: number;
  unestimated: number;
  remainingMins: number;
};
export type Workload = { weekStart: string; rows: WorkloadRow[] };

/** How a shift ended: a real check out, the site going quiet, or the backstop. */
export type EndedBy = "THEM" | "DISCONNECT" | "SYSTEM";

/** One stretch of work. `endedAt` null means the clock is still running. */
export type Shift = {
  id: string;
  startedAt: string;
  endedAt: string | null;
  endedBy: EndedBy | null;
  /** The person did not punch this end; the server wrote it. */
  endedAutomatically: boolean;
};

/** One person's day on the attendance report. Times are in that person's own zone. */
export type AttendanceDay = {
  date: string;
  weekday: string;
  userId: string;
  name: string;
  title: string;
  team: string | null;
  timezone: string;
  firstIn: string;
  lastOut: string | null;
  shiftCount: number;
  minutes: number;
  /** Every punch of the day, in order — three times in and out is three pairs. */
  punches: { in: string; out: string | null; minutes: number; closedBy: "them" | "disconnect" | "system" | "running" }[];
  /** Some part of this day was closed by the server rather than by the person. */
  guessed: boolean;
};

export type AttendanceReport = {
  from: string;
  to: string;
  days: AttendanceDay[];
  shifts: {
    date: string;
    userId: string;
    name: string;
    checkedIn: string;
    checkedOut: string | null;
    minutes: number;
    closedBy: "them" | "disconnect" | "system" | "running";
  }[];
  totals: { id: string; name: string; title: string; minutes: number; days: number }[];
  people: { id: string; name: string }[];
};

/** Somebody's own clock: what is running now, and what the week adds up to. */
export type MyShifts = {
  open: Shift | null;
  /** A recent shift the server had to close, until the person corrects or accepts it. */
  guessed: Shift | null;
  todayMinutes: number;
  weekStart: string;
  weekMinutes: number;
  /** `date` is a plain YYYY-MM-DD in the person's own zone, not an instant. */
  days: { date: string; minutes: number; today: boolean }[];
  shifts: Shift[];
};

// ───────────────────────────── Tasks ─────────────────────────────

export type UserLite = { id: string; name: string; avatarUrl: string | null; title?: string };
/** Set when a task is one department's copy of work raised across several. */
export type DeptLite = { id: string; name: string; color: string };
export type ProjectLite = { id: string; code: string; name: string; color: string };
/** Who a request is for. Null only on requests raised before clients existed. */
export type ClientLite = { id: string; name: string; color: string | null };

/** What a message on a request is. NOTE is internal; the rest left the building. */
export type MessageKind = "NOTE" | "CLIENT_EMAIL" | "CLIENT_REPLY" | "CLIENT_REMINDER" | "APEX_REPLY";
/** One message in a request's correspondence, as the thread endpoint returns it. */
export type ThreadMessage = {
  id: string;
  body: string;
  kind: MessageKind;
  author: string;
  createdAt: string;
  sentTo: { name: string; email: string; line: string }[];
  attachments: { id: string; filename: string; size: number; contentType: string }[];
};
export type Thread = { total: number; skip: number; messages: ThreadMessage[] };

/** One file on a request, with the message it arrived with. */
export type RequestFile = {
  id: string;
  messageId: string;
  filename: string;
  size: number;
  contentType: string;
  kind: MessageKind;
  author: string;
  at: string;
};

/** One bug found against a request. */
export type Bug = {
  id: string;
  number: number;
  type: string;
  severity: string;
  status: string;
  environment: string;
  dbEnvironment: string;
  release: string | null;
  bugPath: string | null;
  programPath: string | null;
  testDetails: string;
  devDetails: string | null;
  retestDetails: string | null;
  devUser: { id: string; name: string } | null;
  createdBy: { id: string; name: string } | null;
  createdAt: string;
  solvedAt: string | null;
  closedAt: string | null;
  attachments: { id: string; filename: string; size: number }[];
  /** The task it is about, when it is about one. */
  task?: string | null;
};

export type RequestComment = {
  id: string;
  body: string;
  createdAt: string;
  author: UserLite | null;
  kind: MessageKind;
  /** Who it reached, as recorded when it was sent. Empty on an internal note. */
  sentTo: { name: string; email: string; line: string }[];
  attachments: { id: string; filename: string; size: number; contentType: string }[];
};

export type RequestSummary = {
  id: string;
  number: number;
  title: string;
  type: string;
  priority: string;
  status: string;
  dueDate: string | null;
  closedAt: string | null;
  createdAt: string;
  project: ProjectLite;
  client: ClientLite | null;
  /** What this team calls a review finding: BUG for engineering, CORRECTION elsewhere. */
  findingLabel?: "BUG" | "CORRECTION";
  owner: UserLite | null;
  approval: RequestApproval;
  phases: RequestPhases;
};

export type TreeRequest = RequestSummary & {
  tasks: { id: string; title: string; status: string; dueDate: string | null; assignees: UserLite[]; department: DeptLite | null }[];
};
export type TaskTree = { scope?: "all" | "mine"; waitingInfo: number; waitingPrereq: number; requests: TreeRequest[] };

/** Whether a task raised for someone else has been posted yet. */
export type TaskApproval = {
  status: "PENDING" | "APPROVED" | "REJECTED";
  note: string | null;
  decidedAt: string | null;
  canDecide: boolean;
};

export type TaskItem = {
  id: string;
  title: string;
  description: string | null;
  kind: string;
  status: string;
  estimateMins: number | null;
  dueDate: string | null;
  plannedWeek: string | null;
  blocker: string | null;
  order: number;
  completedAt: string | null;
  createdAt: string;
  /** Everybody on the task. Shared work keeps one task rather than a copy each. */
  assignees: UserLite[];
  department: DeptLite | null;
  approval: TaskApproval;
  attachments: Attachment[];
  canEdit: boolean; // may change the status
  canManage?: boolean; // may edit details / delete (admins only)
  canAttach: boolean; // may add and open files: admins, anyone on it, whoever raised it
};

/** One file attached to a task. The bytes live in object storage, not in MongoDB. */
export type Attachment = {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  uploadedBy: string | null;
  uploadedAt: string | null;
};

// ── The three-phase workflow on a request ──

/** Whether a new request has been approved, and whether this viewer may decide it. */
export type RequestApproval = {
  status: "PENDING" | "APPROVED" | "REJECTED";
  /** Opened without review, because whoever raised it can approve requests. */
  auto: boolean;
  bypassed: boolean;
  note: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  canDecide: boolean;
};

export type PhaseName = "acceptance" | "analysis" | "development";
export type PhaseAction = "accept" | "finalize" | "review" | "cancel";
export type AcceptAs = "NEW_REQUEST" | "ISSUE" | "SUPPORT";
export type PhaseRequestType = "IMPROVEMENT" | "SUPPORT" | "FIX" | "CONTENT" | "OTHER";

type PhaseBase = {
  activated: boolean;
  /** false while an earlier phase is unfinished — the card stays locked. */
  open: boolean;
  actedAt: string | null;
};

export type RequestPhases = {
  acceptance: PhaseBase & {
    status: "PENDING" | "ACCEPTED" | "CANCELLED";
    acceptAs: AcceptAs | null;
    requestType: PhaseRequestType | null;
  };
  analysis: PhaseBase & {
    status: "PENDING" | "FINALIZED" | "CANCELLED";
    deliveryDate: string | null;
    analysisHours: number | null;
    developmentHours: number | null;
  };
  development: PhaseBase & {
    status: "PENDING" | "REVIEW" | "FINALIZED" | "CANCELLED";
    reviewAt: string | null;
  };
};

export type RequestDetail = RequestSummary & {
  description: string | null;
  createdBy: UserLite | null;
  canEdit: boolean;
  /** true when the viewer only sees their own tasks in this request */
  partial?: boolean;
  /** Admins and the request's owner (the department manager) may reassign its tasks. */
  canAssign?: boolean;
  tasks: TaskItem[];
  comments: RequestComment[];
};
export type RequestActivity = { id: string; summary: string; createdAt: string; actor: { name: string } | null };
export type RequestResponse = { request: RequestDetail; activity: RequestActivity[] };

export type WeekTask = TaskItem & {
  request: { number: number; title: string; project: { code: string; color: string } };
};

export type MyWeek = {
  person: { id: string; name: string; title: string; avatarUrl: string | null; timezone: string; weeklyCapacityMins: number };
  weekStart: string;
  currentWeek: string;
  isCurrentWeek: boolean;
  today: string;
  tasks: WeekTask[];
  overdue: WeekTask[];
};

/** A project's department manager (owner of its requests) and who its tasks may go to. */
export type TeamPerson = { id: string; name: string; title: string; avatarUrl: string | null };
export type ProjectTeam = { lead: TeamPerson | null; department: { id: string; name: string } | null; members: TeamPerson[] };

export type ClientRow = {
  id: string;
  name: string;
  /** Where a request raised in this client's portal lands. */
  defaultProject?: string | null;
  color: string;
  description: string | null;
  archived: boolean;
  openRequests: number;
  totalRequests: number;
};

export type ProjectRow = ProjectLite & {
  description: string | null;
  archived: boolean;
  department: { id: string; name: string } | null;
  openRequests: number;
  totalRequests: number;
};

// ───────────────────────────── People ─────────────────────────────

export type DeptRef = { id: string; name: string; color: string };
export type PersonRef = { id: string; name: string; title: string; avatarUrl?: string | null };

export type OrgPerson = {
  id: string;
  name: string;
  title: string;
  avatarUrl: string | null;
  managerId: string | null;
  departmentId: string | null;
  departmentName: string | null;
  departmentColor: string | null;
  /** Where they sit among the people reporting to the same manager. */
  orgOrder: number;
};

export type DirectoryPerson = {
  id: string;
  name: string;
  title: string;
  email: string;
  phone?: string | null;
  whatsapp?: string | null;
  avatarUrl?: string | null;
  timezone: string;
  department: DeptRef | null;
  manager: { id: string; name: string } | null;
};

export type Person = {
  id: string;
  email: string;
  name: string;
  title: string;
  role: "ADMIN" | "MANAGER" | "MEMBER" | "CLIENT";
  avatarUrl?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  bio?: string | null;
  responsibilities?: string | null;
  urgentContact?: string | null;
  timezone: string;
  weeklyCapacityMins: number;
  active: boolean;
  mustChangePassword: boolean;
  validUntil?: string | null;
  lastLoginAt?: string | null;
};

export type ProfileResponse = {
  person: Person & { department: DeptRef | null; manager: PersonRef | null };
  reports: PersonRef[];
  availability: { id: string; dayOfWeek: number; startMinute: number; endMinute: number; kind: string; note?: string | null }[];
  stats: { openTasks: number; overdueTasks: number } | null; // null: not visible to this viewer
  canEdit: boolean;
};

/** A team as the org chart draws it: where it sits, and who answers for it. */
export type OrgDept = {
  id: string;
  name: string;
  color: string;
  description?: string | null;
  parentId: string | null;
  lead: { name: string; title: string | null } | null;
};

export type Team = {
  id: string;
  name: string;
  description?: string | null;
  color: string;
  order: number;
  lead: string | null;
  /** The team this one sits under on the chart. Null is top level. */
  parent?: string | null;
  /** What this team calls a review finding: BUG or CORRECTION. */
  findingLabel?: string;
};

export type TeamsResponse = {
  unassigned: number;
  teams: (Omit<Team, "lead"> & {
    lead: PersonRef | null;
    members: { id: string; name: string; avatarUrl: string | null }[];
    openTasks: number | null;
  })[];
};

export type TeamResponse = {
  team: Team;
  members: OrgPerson[];
  openTasks: Record<string, number> | null;
  projects: { id: string; code: string; name: string; color: string }[];
  others: { id: string; name: string; department: { id: string; name: string } | null }[];
  counts: { members: number; projects: number };
};

export type AdminUser = Person & {
  department: { id: string; name: string } | null;
  manager?: string | null;
  /** The last time they did anything. Absent for an account that has never been used. */
  lastSeenAt?: string | null;
  /** Whether the portal has heard from them in the last few minutes. Decided server-side. */
  online?: boolean;
};
export type AccountUser = Person & { department: string | null; manager: string | null; client: string | null };
export type CreatedAccount = { user: AdminUser; tempPassword: string };

// ───────────────────────────── Schedule ─────────────────────────────

export type Segment = { column: number; start: number; end: number };

export type Attendee = { userId: string; name: string; timezone: string; avatarUrl: string | null; status: string };

export type Meeting = {
  id: string;
  title: string;
  purpose: string | null;
  agenda: string | null;
  location: string | null;
  recurrence: "WEEKLY" | "ONCE";
  dayOfWeek: number | null;
  date: string | null;
  startMinute: number;
  endMinute: number;
  timezone: string;
  validFrom: string | null;
  validUntil: string | null;
  organizerId: string | null;
  attendees: Attendee[];
};

export type Conflict = { name: string; local: string };

export type ScheduleMeeting = Meeting & {
  occurrence: { start: string; end: string; local: string } | null;
  conflicts: Conflict[];
};

export type Occurrence = {
  meetingId: string;
  start: string;
  end: string;
  segments: Segment[];
  attendeeTimes: { userId: string; name: string; zone: string; label: string; status: string }[];
  mismatch: boolean;
};

export type DayCell = {
  windows: { start: number; end: number; kind: string; note: string | null }[];
  markers: { kind: string; note: string | null }[];
  meetings: { id: string; title: string; start: number; end: number; status: string }[];
};

export type SchedulePerson = { id: string; name: string; title: string; avatarUrl: string | null; timezone: string };

export type AvailabilityRow = { person: SchedulePerson; days: DayCell[] };

export type ZoneOption = { value: string; label: string };

export type ScheduleData = {
  week: string;
  currentWeek: string;
  zone: string;
  zoneLabel: string;
  zones: ZoneOption[];
  todayColumn: number | null;
  occurrences: Occurrence[];
  rows: AvailabilityRow[];
  meetings: ScheduleMeeting[];
};

export type MeetingFormOptions = { people: SchedulePerson[]; zones: ZoneOption[] };
export type MeetingResponse = { meeting: Meeting; conflicts: Conflict[] };

export type AvailabilityWindow = {
  id: string;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
  kind: string;
  note?: string | null;
};

export type AvailabilityResponse = {
  user: { id: string; name: string; title: string; avatarUrl?: string | null; timezone: string };
  zoneLabel: string;
  windows: AvailabilityWindow[];
  team: { id: string; name: string }[];
};

/** Window as sent when saving availability (times as "HH:MM"). */
export type AvailabilityWindowInput = { dayOfWeek: number; kind: string; start?: string; end?: string; note?: string | null };

// ───────────────────────────── Reports ─────────────────────────────

export type CompletedTask = {
  id: string;
  title: string;
  kind: string;
  estimateMins: number | null;
  completedAt: string;
  dueDate: string | null;
  /** null when the task had no due date */
  onTime: boolean | null;
  assignees: { id: string; name: string; avatarUrl: string | null; title: string }[];
  request: { number: number; title: string; project: { id: string; code: string; name: string; color: string } } | null;
};

// ── Sales pipeline ──

export type LeadStage = "TO_CONTACT" | "CONTACTED" | "LEAD" | "WON" | "LOST";

export type Lead = {
  id: string;
  company: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  stage: LeadStage;
  owner: { id: string; name: string; avatarUrl: string | null } | null;
  lastContactedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type LeadBoard = {
  /** "all" for admins, "mine" for everyone else. */
  scope: "all" | "mine";
  canAssign: boolean;
  byStage: Record<LeadStage, number>;
  total: number;
  open: number;
  /** Share of decided prospects that were won, or null when none are decided yet. */
  wonRate: number | null;
  leads: Lead[];
};

// ── Marketing content ──

export type PostPlatform = "INSTAGRAM" | "LINKEDIN" | "FACEBOOK" | "TIKTOK" | "YOUTUBE" | "X" | "OTHER";
export type PostKind = "VIDEO" | "REEL" | "POST" | "STORY" | "ARTICLE" | "OTHER";
export type PostStatus = "PLANNED" | "IN_PROGRESS" | "PUBLISHED";

export type ContentPost = {
  id: string;
  title: string;
  platform: PostPlatform;
  kind: PostKind;
  status: PostStatus;
  url: string | null;
  caption: string | null;
  scheduledFor: string | null;
  publishedAt: string | null;
  owner: { id: string; name: string; avatarUrl: string | null } | null;
  createdAt: string;
};

export type ContentBoard = {
  scope: "all" | "mine";
  canAssign: boolean;
  byStatus: Record<PostStatus, number>;
  byPlatform: Record<PostPlatform, number>;
  total: number;
  posts: ContentPost[];
};

export type CompletedReport = {
  from: string;
  to: string;
  timezone: string;
  total: number;
  estimateMins: number;
  onTime: number;
  late: number;
  byPerson: { person: CompletedTask["assignees"][number] | null; count: number; estimateMins: number; onTime: number; late: number }[];
  byProject: { project: NonNullable<CompletedTask["request"]>["project"]; count: number; estimateMins: number }[];
  tasks: CompletedTask[];
};
