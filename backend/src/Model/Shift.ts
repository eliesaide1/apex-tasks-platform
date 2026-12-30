import { Schema } from "mongoose";
import { baseOptions, defineModel } from "./base";

const { ObjectId } = Schema.Types;

/**
 * One stretch of work, from punching in to punching out.
 *
 * A shift ends when the person checks out, or when the site goes quiet: while it is open
 * the page says "still here" every half minute, and silence for longer than the grace
 * window means they are gone — a closed tab, a shut laptop, a dropped connection. The
 * shift is then closed at `lastBeatAt`, the moment they actually went quiet, rather than
 * at the moment the server noticed.
 *
 * `endedBy` says which of those happened, because a time nobody punched should never pass
 * for one somebody did. THEM is a real check out; DISCONNECT is the site going quiet;
 * SYSTEM is the backstop for a tab left running on a machine nobody is at.
 */
const shiftSchema = new Schema(
  {
    user: { type: ObjectId, ref: "User", required: true },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date, default: null },
    /** Last time the person's page said it was still there. */
    lastBeatAt: { type: Date, default: null },
    endedBy: { type: String, enum: ["THEM", "DISCONNECT", "SYSTEM"], default: null },
    endedAutomatically: { type: Boolean, default: false },
    /** Set when the person fixes an end the server wrote for them. */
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
