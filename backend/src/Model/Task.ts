import { Schema } from "mongoose";
import { attachmentSchema } from "./attachment";
import { baseOptions, defineModel } from "./base";

const { ObjectId } = Schema.Types;

// One uploaded file. The bytes live in object storage; only this metadata is in MongoDB.


const taskSchema = new Schema(
  {
    title: { type: String, required: true },
    description: String,
    kind: { type: String, default: "General" },
    status: { type: String, enum: ["TODO", "IN_PROGRESS", "BLOCKED", "DONE"], default: "TODO" },
    estimateMins: Number,
    dueDate: Date,
    plannedWeek: Date, // Monday (UTC midnight) of the week it is planned for
    blocker: String,
    order: { type: Number, default: 0 },
    completedAt: Date,
    request: { type: ObjectId, ref: "Request", required: true, index: true },
    // Set when the task was raised for several departments at once: each gets its own
    // task, carrying its own status and people, so one finishing leaves the rest open.
    department: { type: ObjectId, ref: "Department", default: null },
    /**
     * Everybody on this task.
     *
     * A list rather than one person, because work is shared: two developers on the same
     * screen, or a writer and a designer on the same post. One task with two names on it
     * keeps one status and one conversation, where two copies of it would drift apart and
     * both be half true.
     *
     * Mongo matches `{ assignees: id }` against an array the same way it matched the old
     * single field, so "tasks that are mine" reads exactly as it did.
     */
    assignees: { type: [{ type: ObjectId, ref: "User" }], default: [], index: true },
    createdBy: { type: ObjectId, ref: "User", default: null },
    meeting: { type: ObjectId, ref: "Meeting", default: null },
    attachments: { type: [attachmentSchema], default: [] },
    // A task raised for someone else is not posted until Gabriel approves it: until then
    // the assignee never sees it and it counts towards nobody's week.
    approval: {
      type: new Schema(
        {
          status: { type: String, enum: ["PENDING", "APPROVED", "REJECTED"], default: "APPROVED" },
          decidedBy: { type: ObjectId, ref: "User", default: null },
          decidedAt: Date,
          note: String,
        },
        { _id: false },
      ),
      default: () => ({ status: "APPROVED" }),
    },
  },
  baseOptions(),
);

// Done report: tasks completed in a period.
taskSchema.index({ completedAt: -1 });

export const Task = defineModel("Task", taskSchema);
