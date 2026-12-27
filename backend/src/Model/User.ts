import { Schema, type HydratedDocument, type InferSchemaType } from "mongoose";
import { ROLES } from "../Application/Shared/constants";
import { baseOptions, defineModel } from "./base";

const { ObjectId } = Schema.Types;

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    mustChangePassword: { type: Boolean, default: true },
    name: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true }, // job title on the org chart, e.g. "CTO"
    // Taken from the shared list rather than repeated here: the two copies drifted the
    // moment a role was added, and the schema's copy wins — it refuses the write after
    // every layer above it has accepted the value as valid.
    role: { type: String, enum: ROLES, default: "MEMBER" },
    avatarUrl: String,
    phone: String,
    whatsapp: String,
    bio: String,
    responsibilities: String,
    urgentContact: String,
    timezone: { type: String, default: "Asia/Beirut" }, // IANA zone
    weeklyCapacityMins: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
    validUntil: Date,
    lastLoginAt: Date,
    /**
     * The last time they did anything, as opposed to the last time they typed a password.
     *
     * A session lasts two weeks, so somebody using the portal every day signs in roughly
     * once a fortnight — which made "last sign-in" read as though the most active person
     * in the company had wandered off. Written at most once every few minutes, because
     * the question it answers is "are they around", not "what millisecond was that".
     */
    lastSeenAt: Date,
    // Sessions issued before this are refused, which ends them without touching anyone
    // else's. Stamped when an account's access is changed underneath the person holding
    // it — a sign-in address moving, say — since the session itself carries only the
    // account's id and would otherwise survive the change unaffected.
    sessionsValidFrom: Date,
    manager: { type: ObjectId, ref: "User", default: null },
    // Set only on CLIENT accounts: which client this person signs in on behalf of. It is
    // the whole of their access — every request they can see is one filed against it.
    client: { type: ObjectId, ref: "Client", default: null },
    // Where this person sits among the people who report to the same manager. Alphabetical
    // order is a fact about names, not about the company: the chart is read as a statement
    // of how the place is arranged, and the senior person belonging second from the left
    // is part of that statement.
    orgOrder: { type: Number, default: 0 },
    department: { type: ObjectId, ref: "Department", default: null },
    // New-request approval. Flags rather than names, so the chain survives people
    // changing roles or leaving.
    canApproveRequests: { type: Boolean, default: false }, // may approve others' requests
    skipsRequestApproval: { type: Boolean, default: false }, // own requests open straight away
    // Tasks raised for other people. Named separately from request approval because the
    // two chains differ: requests take Gabriel or Elie, tasks take Gabriel.
    canApproveTasks: { type: Boolean, default: false },
    skipsTaskApproval: { type: Boolean, default: false }, // own tasks post straight away
  },
  baseOptions(["passwordHash"]),
);

export const User = defineModel("User", userSchema);

/**
 * Everyone who works here. Spread into any query that lists people *as colleagues* —
 * assignee pickers, the directory, the org chart, the schedule, workload, announcements.
 *
 * Client accounts are users so that they can sign in, and nothing more than that. Without
 * this they would turn up as someone to assign a task to, someone to book a meeting with,
 * and a face on the org chart, because every one of those lists is "the active users".
 * Admin → Users deliberately does not use it: an account you cannot see is one you cannot
 * manage.
 */
export const STAFF = { role: { $ne: "CLIENT" } } as const;

export type UserDoc = HydratedDocument<InferSchemaType<typeof userSchema>>;
