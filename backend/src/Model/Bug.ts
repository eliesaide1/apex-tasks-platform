import { Schema } from "mongoose";
import { attachmentSchema } from "./attachment";
import { baseOptions, defineModel } from "./base";
import { BUG_ENVIRONMENTS, BUG_SEVERITIES, BUG_STATUSES, BUG_TYPES } from "../Application/Shared/constants";

const { ObjectId } = Schema.Types;

// A bug found against a request.
//
// Numbered within its request rather than globally: people say "bug 3 on #47", and a
// global counter would make that "bug 1512", which nobody can hold in their head or
// match to anything they can see on the screen.
const bugSchema = new Schema(
  {
    request: { type: ObjectId, ref: "Request", required: true, index: true },
    /**
     * The task this is about, when it is about one.
     *
     * Delivery marks every task done. If what was delivered is wrong, the task that
     * carried it is not done — so naming it here puts it back on somebody's list instead
     * of leaving a reopened request whose work all still reads as finished.
     */
    task: { type: ObjectId, ref: "Task", default: null },
    number: { type: Number, required: true },
    type: { type: String, enum: BUG_TYPES, default: "ERROR" },
    severity: { type: String, enum: BUG_SEVERITIES, default: "MEDIUM" },
    status: { type: String, enum: BUG_STATUSES, default: "OPEN" },
    environment: { type: String, enum: BUG_ENVIRONMENTS, default: "QA" },
    // Where the database behind it lives, which is often not where the app does — the
    // same build against yesterday's data is a different bug from against today's.
    dbEnvironment: { type: String, enum: BUG_ENVIRONMENTS, default: "QA" },
    release: String,
    /** Where in the product it happens, in whatever words the team uses for places. */
    bugPath: String,
    /** Where in the code it was traced to, filled in by whoever looked. */
    programPath: String,
    /** What was done and what happened — written by whoever found it. */
    testDetails: { type: String, required: true },
    /** What was changed — written by whoever fixed it. */
    devDetails: String,
    /** What was checked afterwards, and whether it held. */
    retestDetails: String,
    devUser: { type: ObjectId, ref: "User", default: null },
    createdBy: { type: ObjectId, ref: "User", default: null },
    solvedAt: Date,
    closedAt: Date,
    attachments: { type: [attachmentSchema], default: [] },
  },
  baseOptions(),
);
bugSchema.index({ request: 1, number: 1 }, { unique: true });

export const Bug = defineModel("Bug", bugSchema);
