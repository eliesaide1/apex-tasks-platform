import { Schema } from "mongoose";
import { attachmentSchema } from "./attachment";
import { baseOptions, defineModel } from "./base";

const { ObjectId } = Schema.Types;

// A request moves through three phases, named so they read the same in every department. Each is activated, filled in, then closed with
// an action (accept / finalize) or cancelled. A phase only opens once the one before it
// is done — except Support, which finishes at acceptance (handled by email, client side).
const acceptanceSchema = new Schema(
  {
    activated: { type: Boolean, default: false },
    // What the request is being accepted as, and the type it is filed under.
    acceptAs: { type: String, enum: ["NEW_REQUEST", "ISSUE", "SUPPORT", null], default: null },
    requestType: { type: String, enum: ["IMPROVEMENT", "SUPPORT", "FIX", "CONTENT", "OTHER", null], default: null },
    status: { type: String, enum: ["PENDING", "ACCEPTED", "CANCELLED"], default: "PENDING" },
    actedBy: { type: ObjectId, ref: "User", default: null },
    actedAt: Date,
  },
  { _id: false },
);

const analysisSchema = new Schema(
  {
    activated: { type: Boolean, default: false },
    deliveryDate: Date,
    analysisHours: Number, // 8 h = 1 day
    developmentHours: Number,
    status: { type: String, enum: ["PENDING", "FINALIZED", "CANCELLED"], default: "PENDING" },
    actedBy: { type: ObjectId, ref: "User", default: null },
    actedAt: Date,
  },
  { _id: false },
);

const developmentSchema = new Schema(
  {
    activated: { type: Boolean, default: false },
    status: { type: String, enum: ["PENDING", "REVIEW", "FINALIZED", "CANCELLED"], default: "PENDING" },
    reviewAt: Date,
    actedBy: { type: ObjectId, ref: "User", default: null },
    actedAt: Date,
  },
  { _id: false },
);

// A request/ticket holding one or more tasks. `number` is the human-facing #id.
const requestSchema = new Schema(
  {
    number: { type: Number, required: true, unique: true },
    title: { type: String, required: true },
    description: String,
    type: { type: String, enum: ["TASK", "FEATURE", "BUG", "CONTENT", "SUPPORT"], default: "TASK" },
    priority: { type: String, enum: ["LOW", "MEDIUM", "HIGH", "URGENT"], default: "MEDIUM" },
    status: {
      type: String,
      enum: ["OPEN", "IN_PROGRESS", "WAITING_INFO", "WAITING_PREREQ", "DONE", "CANCELLED"],
      default: "OPEN",
    },
    dueDate: Date,
    closedAt: Date,
    project: { type: ObjectId, ref: "Project", required: true, index: true },
    // Who the work is for. Not required at the schema level, because thirty requests
    // predate clients existing and a required field would have made every one of them
    // unsaveable; the form asks for it, and raising a new request without one is refused.
    client: { type: ObjectId, ref: "Client", default: null, index: true },
    // What the request arrived with — the brief, the mock-up, the screenshot of what is
    // wrong — as opposed to what was said about it afterwards, which hangs off messages.
    attachments: { type: [attachmentSchema], default: [] },
    createdBy: { type: ObjectId, ref: "User", default: null },
    owner: { type: ObjectId, ref: "User", default: null },
    // A new request waits for approval before it becomes real work. Gabriel's open
    // straight away; Elie's need Gabriel; everyone else's need either of them.
    approval: {
      type: new Schema(
        {
          status: { type: String, enum: ["PENDING", "APPROVED", "REJECTED"], default: "PENDING" },
          decidedBy: { type: ObjectId, ref: "User", default: null },
          decidedAt: Date,
          note: String, // why it was rejected
          // True when it opened without review: the author skips approval, or ticked bypass.
          auto: { type: Boolean, default: false },
          bypassed: { type: Boolean, default: false },
        },
        { _id: false },
      ),
      default: () => ({}),
    },
    /**
     * Delivered, and waiting to be tested before it counts as finished.
     *
     * Finalising says the work is done; it does not say anybody has looked at it. These
     * are two different claims by two different people, and a request that closes on the
     * first of them is one the client finds the bugs in. PENDING holds it on the approval
     * page until an admin either signs it off or raises a bug, which sends it back.
     */
    signOff: {
      type: new Schema(
        {
          status: { type: String, enum: ["NONE", "PENDING", "APPROVED"], default: "NONE" },
          decidedBy: { type: ObjectId, ref: "User", default: null },
          decidedAt: Date,
        },
        { _id: false },
      ),
      default: () => ({}),
    },
    phases: {
      type: new Schema(
        {
          acceptance: { type: acceptanceSchema, default: () => ({}) },
          analysis: { type: analysisSchema, default: () => ({}) },
          development: { type: developmentSchema, default: () => ({}) },
        },
        { _id: false },
      ),
      default: () => ({}),
    },
  },
  baseOptions(),
);

export const Request = defineModel("Request", requestSchema);
