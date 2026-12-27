import { Schema } from "mongoose";
import { baseOptions, defineModel } from "./base";

const { ObjectId } = Schema.Types;

const departmentSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    description: String,
    color: { type: String, default: "#087c73" },
    order: { type: Number, default: 0 },
    lead: { type: ObjectId, ref: "User", default: null },
    /**
     * The team this one sits under.
     *
     * A company is not a flat list of departments: software, AI and QA all answer to
     * technology, and drawing them side by side with the executive office says something
     * untrue about how the place is arranged. Null means top level.
     */
    parent: { type: ObjectId, ref: "Department", default: null },
  },
  baseOptions(),
);

export const Department = defineModel("Department", departmentSchema);
