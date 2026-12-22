import { Schema } from "mongoose";
import { attachmentSchema } from "./attachment";
import { baseOptions, defineModel } from "./base";

const { ObjectId } = Schema.Types;

const commentSchema = new Schema(
  {
    body: { type: String, required: true },
    /**
     * What this is, in the trail of correspondence on a request.
     *
     * NOTE is the internal discussion the portal has always had. The rest are messages
     * that left the building, kept on the request rather than in somebody's mailbox —
     * "has the client been answered?" is otherwise a question only the person who sent
     * the reply can answer, and only from memory.
     */
    kind: {
      type: String,
      enum: ["NOTE", "CLIENT_EMAIL", "CLIENT_REPLY", "CLIENT_REMINDER", "APEX_REPLY"],
      default: "NOTE",
    },
    /**
     * Who the message actually went to, recorded at the moment it was sent.
     *
     * A snapshot rather than something worked out again later: the whole value of the
     * trail is answering "who was told, and when", and recomputing it would answer the
     * different question of who would be told if it were sent today — after people have
     * moved teams, left, or been added to the settings.
     */
    sentTo: {
      type: [new Schema({ name: String, email: String, line: { type: String, enum: ["TO", "CC", "BCC"] } }, { _id: false })],
      default: [],
    },
    author: { type: ObjectId, ref: "User", default: null },
    request: { type: ObjectId, ref: "Request", default: null, index: true },
    task: { type: ObjectId, ref: "Task", default: null },
    // Who was named in the comment with /p or /d. Stored as ids rather than parsed back
    // out of the text, so renaming a person or a department cannot break a past mention.
    // What was sent with it. The brief, the screenshot of what is wrong, the signed
    // quote — on the message it arrived with rather than loose on the request, so the
    // trail reads as the conversation it was.
    attachments: { type: [attachmentSchema], default: [] },
    mentions: {
      type: new Schema(
        {
          users: { type: [{ type: ObjectId, ref: "User" }], default: [] },
          departments: { type: [{ type: ObjectId, ref: "Department" }], default: [] },
        },
        { _id: false },
      ),
      default: () => ({ users: [], departments: [] }),
    },
  },
  baseOptions(),
);
// Being mentioned is one of the ways a request becomes visible to you.
commentSchema.index({ request: 1, "mentions.users": 1 });

export const Comment = defineModel("Comment", commentSchema);
