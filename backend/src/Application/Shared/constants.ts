// Enum-like values (SQLite has no enums). Keep labels and colors next to the values
// so every screen renders statuses the same way.

export const ROLES = ["ADMIN", "MANAGER", "MEMBER", "CLIENT"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  MANAGER: "Manager",
  MEMBER: "Member",
  // Not staff. A client signs in to watch their own requests and chase them, and reaches
  // nothing else in the portal — see confineClients.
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

// Sales pipeline. A prospect is worked down this list; WON and LOST close it.
export const LEAD_STAGES = ["TO_CONTACT", "CONTACTED", "LEAD", "WON", "LOST"] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];
export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  TO_CONTACT: "To contact",
  CONTACTED: "Contacted",
  LEAD: "Lead",
  WON: "Won",
  LOST: "Lost",
};
/** Stages that close a prospect out: they stop counting as open pipeline. */
export const LEAD_CLOSED_STAGES: readonly LeadStage[] = ["WON", "LOST"];

// Marketing content. One row per platform: the same video goes out on different days
// with a different caption and its own link.
export const POST_PLATFORMS = ["INSTAGRAM", "LINKEDIN", "FACEBOOK", "TIKTOK", "YOUTUBE", "X", "OTHER"] as const;
export type PostPlatform = (typeof POST_PLATFORMS)[number];
export const POST_PLATFORM_LABELS: Record<PostPlatform, string> = {
  INSTAGRAM: "Instagram",
  LINKEDIN: "LinkedIn",
  FACEBOOK: "Facebook",
  TIKTOK: "TikTok",
  YOUTUBE: "YouTube",
  X: "X",
  OTHER: "Other",
};

export const POST_KINDS = ["VIDEO", "REEL", "POST", "STORY", "ARTICLE", "OTHER"] as const;
export type PostKind = (typeof POST_KINDS)[number];
export const POST_KIND_LABELS: Record<PostKind, string> = {
  VIDEO: "Video",
  REEL: "Reel",
  POST: "Post",
  STORY: "Story",
  ARTICLE: "Article",
  OTHER: "Other",
};

export const POST_STATUSES = ["PLANNED", "IN_PROGRESS", "PUBLISHED"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];
export const POST_STATUS_LABELS: Record<PostStatus, string> = {
  PLANNED: "Planned",
  IN_PROGRESS: "In production",
  PUBLISHED: "Published",
};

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
