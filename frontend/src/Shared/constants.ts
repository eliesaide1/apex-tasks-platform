// Enum-like values (SQLite has no enums). Keep labels and colors next to the values
// so every screen renders statuses the same way.

export const ROLES = ["ADMIN", "MANAGER", "MEMBER", "CLIENT"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  MANAGER: "Manager",
  MEMBER: "Member",
  CLIENT: "Client",
};

export const REQUEST_STATUSES = [
  "OPEN",
  "IN_PROGRESS",
  "WAITING_INFO",
  "WAITING_PREREQ",
  "DONE",
  "CANCELLED",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  WAITING_INFO: "Waiting info",
  WAITING_PREREQ: "Waiting prerequisite",
  DONE: "Done",
  CANCELLED: "Cancelled",
};

export const TASK_STATUSES = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  TODO: "To do",
  IN_PROGRESS: "In progress",
  BLOCKED: "Blocked",
  DONE: "Done",
};

export const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  URGENT: "Urgent",
};

export const REQUEST_TYPES = ["TASK", "FEATURE", "BUG", "CONTENT", "SUPPORT"] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];
export const REQUEST_TYPE_LABELS: Record<RequestType, string> = {
  TASK: "Task",
  FEATURE: "Feature",
  BUG: "Bug",
  CONTENT: "Content",
  SUPPORT: "Support",
};

export const TASK_KINDS = [
  "General",
  "Analysis",
  "Development",
  "Design",
  "Content",
  "Marketing",
  "Sales",
  "Support",
  "Review",
] as const;

export const AVAILABILITY_KINDS = ["AVAILABLE", "WORK", "OFF", "UNSPECIFIED"] as const;
export type AvailabilityKind = (typeof AVAILABILITY_KINDS)[number];

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// Display order for the work week (Monday first).
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export const TIMEZONES = [
  "Asia/Beirut",
  "Asia/Riyadh",
  "Asia/Dubai",
  "Africa/Cairo",
  "Europe/London",
  "Europe/Paris",
  "America/Sao_Paulo",
  "America/New_York",
  "UTC",
];

// ── Bugs. Mirrors the server's list, which is the one that decides. ──
export const BUG_TYPES = ["ERROR", "VALIDATION", "CALCULATION", "DISPLAY", "PERFORMANCE", "DATA", "CRASH", "OTHER"] as const;
export type BugType = (typeof BUG_TYPES)[number];
export const BUG_TYPE_LABELS: Record<BugType, string> = {
  ERROR: "Error message",
  VALIDATION: "Validation",
  CALCULATION: "Calculation",
  DISPLAY: "Display / layout",
  PERFORMANCE: "Performance",
  DATA: "Wrong data",
  CRASH: "Crash",
  OTHER: "Other",
};

export const BUG_SEVERITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export type BugSeverity = (typeof BUG_SEVERITIES)[number];
export const BUG_SEVERITY_LABELS: Record<BugSeverity, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High", CRITICAL: "Critical" };

export const BUG_STATUSES = ["OPEN", "IN_PROGRESS", "SOLVED", "RETESTING", "CLOSED", "REJECTED"] as const;
export type BugStatus = (typeof BUG_STATUSES)[number];
export const BUG_STATUS_LABELS: Record<BugStatus, string> = {
  OPEN: "Open",
  IN_PROGRESS: "Being fixed",
  SOLVED: "Solved",
  RETESTING: "Re-testing",
  CLOSED: "Closed",
  REJECTED: "Not a bug",
};

export const BUG_ENVIRONMENTS = ["DEV", "QA", "STAGING", "PRODUCTION"] as const;
export type BugEnvironment = (typeof BUG_ENVIRONMENTS)[number];
export const BUG_ENVIRONMENT_LABELS: Record<BugEnvironment, string> = {
  DEV: "Development",
  QA: "Quality assurance",
  STAGING: "Staging",
  PRODUCTION: "Production",
};
