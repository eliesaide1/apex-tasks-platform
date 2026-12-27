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
    /**
     * What this team calls the things found when reviewing delivered work.
     *
     * Engineering finds bugs. A proposal or a campaign does not have bugs — it has
     * corrections — and calling them bugs in front of the marketing team is the kind of
     * borrowed vocabulary that makes a tool feel like it was built for somebody else. The
     * record is identical either way; only the word changes.
     */
    findingLabel: { type: String, enum: ["BUG", "CORRECTION"], default: "BUG" },
  },
  baseOptions(),
);

export const Department = defineModel("Department", departmentSchema);
