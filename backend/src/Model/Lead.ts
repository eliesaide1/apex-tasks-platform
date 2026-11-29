import { Schema } from "mongoose";
import { baseOptions, defineModel } from "./base";

const { ObjectId } = Schema.Types;

/**
 * A company the sales team intends to contact, and how far it has got.
 *
 * Deliberately not a Task. A task carries one status out of TODO/IN_PROGRESS/BLOCKED/DONE,
 * which cannot express a pipeline — "contacted but not yet a lead" is neither in progress
 * nor blocked — and the Done report counts tasks as delivered work, which a prospect that
 * went nowhere is not. Keeping leads separate also means the sales list can be worked down
 * at its own pace without filling anybody's week or workload.
 */
const leadSchema = new Schema(
  {
    company: { type: String, required: true, trim: true },
    contactName: { type: String, trim: true },
    phone: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    notes: String,
    stage: {
      type: String,
      enum: ["TO_CONTACT", "CONTACTED", "LEAD", "WON", "LOST"],
      default: "TO_CONTACT",
      index: true,
    },
    /** The salesperson working it. Admins see every lead; everyone else sees their own. */
    owner: { type: ObjectId, ref: "User", default: null, index: true },
    createdBy: { type: ObjectId, ref: "User", default: null },
    /**
     * Stamped the first time it leaves "To contact", and refreshed on each later move, so
     * the list can be sorted by what has gone quiet without anyone maintaining a date by
     * hand — the whole point of a tick being one click.
     */
    lastContactedAt: Date,
    closedAt: Date,
  },
  baseOptions(),
);

// The two orderings the list screen uses: a person's own pipeline, and the whole board.
leadSchema.index({ owner: 1, stage: 1, updatedAt: -1 });

export const Lead = defineModel("Lead", leadSchema);
