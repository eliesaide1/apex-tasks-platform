import { Schema } from "mongoose";
import { baseOptions, defineModel } from "./base";

const { ObjectId } = Schema.Types;

/**
 * One stretch of work, from punching in to punching out.
 *
 * The clock lives here rather than in the browser: a shift is open until somebody closes
 * it, so a shut laptop, a dead battery or a lost connection costs nobody their hours, and
 * checking out works from a different device than checking in.
 *
 * `endedAutomatically` marks a shift the server had to close because it was left open
 * past any plausible day. It is a guess, said out loud, so the person can correct it.
 */
const shiftSchema = new Schema(
  {
    user: { type: ObjectId, ref: "User", required: true },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date, default: null },
    endedAutomatically: { type: Boolean, default: false },
    /** Set when the person fixes an end the server guessed. */
    correctedAt: { type: Date, default: null },
  },
  baseOptions(),
);

// Reading somebody's week is always "their shifts, newest first", which is also the
// index every user-scoped query here starts from.
shiftSchema.index({ user: 1, startedAt: -1 });
// One open shift per person, enforced where it cannot be raced: two tabs both pressing
// check in would otherwise leave two clocks running and double the week.
shiftSchema.index({ user: 1 }, { unique: true, partialFilterExpression: { endedAt: null } });

export const Shift = defineModel("Shift", shiftSchema);
