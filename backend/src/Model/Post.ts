import { Schema } from "mongoose";
import { baseOptions, defineModel } from "./base";

const { ObjectId } = Schema.Types;

/**
 * One piece of content on one platform: a reel on Instagram, an article on LinkedIn.
 *
 * Deliberately one row per platform rather than one row with several platforms ticked.
 * The same video goes out on different days, with a different caption and a different
 * link, and it can be live on one platform while still being cut for another — a single
 * shared row would have to carry one date and one status for all of them, which is the
 * same reason a task raised across departments becomes one task each.
 */
const postSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    platform: {
      type: String,
      enum: ["INSTAGRAM", "LINKEDIN", "FACEBOOK", "TIKTOK", "YOUTUBE", "X", "OTHER"],
      default: "INSTAGRAM",
      index: true,
    },
    kind: { type: String, enum: ["VIDEO", "REEL", "POST", "STORY", "ARTICLE", "OTHER"], default: "POST" },
    status: { type: String, enum: ["PLANNED", "IN_PROGRESS", "PUBLISHED"], default: "PLANNED", index: true },
    /** Where it ended up, once it is live. */
    url: String,
    caption: String,
    scheduledFor: Date,
    publishedAt: Date,
    owner: { type: ObjectId, ref: "User", default: null, index: true },
    createdBy: { type: ObjectId, ref: "User", default: null },
  },
  baseOptions(),
);

// The calendar ordering the screen uses, and a person's own content.
postSchema.index({ owner: 1, status: 1, scheduledFor: -1 });

export const Post = defineModel("Post", postSchema);
