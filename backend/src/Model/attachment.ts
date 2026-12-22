import { Schema } from "mongoose";

const { ObjectId } = Schema.Types;

/**
 * One uploaded file, wherever it hangs.
 *
 * Shared by tasks and by the messages on a request, because they are the same thing: a
 * storage key the server chose, the name a person recognises, and who put it there. The
 * two were about to be written twice, and the copy that drifts is always the one the
 * download path trusts.
 */
export const attachmentSchema = new Schema(
  {
    key: { type: String, required: true }, // storage key, server-generated
    filename: { type: String, required: true }, // original name, shown to people
    contentType: { type: String, default: "application/octet-stream" },
    size: { type: Number, default: 0 },
    uploadedBy: { type: ObjectId, ref: "User", default: null },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);
