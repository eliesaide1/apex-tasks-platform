import { Schema } from "mongoose";
import { baseOptions, defineModel } from "./base";

const { ObjectId } = Schema.Types;

// Who the work is for. Every request belongs to exactly one, which is what lets anybody
// answer "whose is this?" from the task tree without opening the request.
//
// Internal work has clients too — APTasksBugs and APTasksProducts — rather than being
// left without one. A bug in our own portal and a product built before anyone has bought
// it are still work done for somebody; it is just that the somebody is us. Spelling that
// out beats a blank that every screen would have to render as "no client" and every
// report would have to decide what to do with.
const clientSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    description: String,
    color: { type: String, default: "#0b1e2c" },
    // Clients end; their requests do not. Archiving keeps the history readable while
    // taking the name out of the dropdowns, which is why there is no delete once a
    // request points at one.
    archived: { type: Boolean, default: false },
    // Where a request raised by this client in their portal lands. They cannot be asked
    // which team should do it — that is an internal question and they have no way to
    // answer it — so it starts somewhere sensible and the approver re-files it if needed.
    defaultProject: { type: ObjectId, ref: "Project", default: null },
  },
  baseOptions(),
);

export const Client = defineModel("Client", clientSchema);
