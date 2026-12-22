// Small reference lists every screen needs for dropdowns and avatars.
import { Client, Department, Project, STAFF, User } from "../../Model";

export async function getLookups() {
  const [users, departments, projects, clients] = await Promise.all([
    User.find({ active: true, ...STAFF }).sort({ name: 1 }).select("name title avatarUrl timezone department manager role weeklyCapacityMins"),
    Department.find().sort({ order: 1, name: 1 }).select("name color lead order"),
    Project.find().sort({ archived: 1, code: 1 }).select("code name color archived department"),
    // Everybody gets the client names: a request that does not say whose it is cannot be
    // read properly, and seeing the name on work you already hold is not the same as
    // being allowed to manage the client list, which stays admin-only.
    Client.find().sort({ archived: 1, name: 1 }).select("name color archived"),
  ]);
  return { users, departments, projects, clients };
}
