// Model layer: MongoDB collections (Mongoose schemas), one file per entity.
// Enum-like string values are listed in Application/Shared/constants.ts.
export { User, STAFF, type UserDoc } from "./User";
export { Department } from "./Department";
export { Availability } from "./Availability";
export { Meeting } from "./Meeting";
export { Shift } from "./Shift";
export { Project } from "./Project";
export { Client } from "./Client";
export { Setting } from "./Setting";
export { Request } from "./Request";
export { Task } from "./Task";
export { Bug } from "./Bug";
export { Lead } from "./Lead";
export { Post } from "./Post";
export { Comment } from "./Comment";
export { Counter, nextRequestNumber } from "./Counter";
export { Activity } from "./Activity";
export { Notification } from "./Notification";
export { Announcement } from "./Announcement";
