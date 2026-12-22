import { Schema } from "mongoose";
import { baseOptions, defineModel } from "./base";

// Portal-wide settings, one document per key.
//
// Key/value rather than a column per setting, because these are decisions about how the
// portal behaves rather than facts about anything in it — and the alternative is a
// one-row collection that grows a field every time somebody wants an address changed
// without a deploy. What each key may contain is enforced in SettingsService, not here.
const settingSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    value: { type: Schema.Types.Mixed, default: null },
  },
  baseOptions(),
);

export const Setting = defineModel("Setting", settingSchema);
