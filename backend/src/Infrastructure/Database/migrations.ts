// Changes to data that have to happen once, on the way up.
//
// Each one must be safe to run again: this is called on every boot, and Render starts a
// fresh process on every deploy. They find nothing and cost a single indexed query once
// the work is done.
import { Task } from "../../Model";

/**
 * A task used to have one assignee; now it has a list.
 *
 * Every task written before that change still carries the old field, and none of them are
 * reachable by the new one — a developer would open their week and find it empty. So the
 * old value becomes the first entry of the new list, and is then dropped so there is only
 * ever one answer to "who is on this".
 */
async function assigneesAreAList() {
  const pending = await Task.countDocuments({ assignee: { $exists: true } });
  if (!pending) return null;

  // Two passes rather than a pipeline update, because the empty case has to produce an
  // empty list and not a list containing null.
  const withSomebody = await Task.collection.updateMany(
    { assignee: { $exists: true, $ne: null } },
    [{ $set: { assignees: ["$assignee"] } }, { $unset: "assignee" }],
  );
  const withNobody = await Task.collection.updateMany(
    { assignee: { $exists: true } },
    [{ $set: { assignees: [] } }, { $unset: "assignee" }],
  );
  return `tasks moved to a list of assignees: ${withSomebody.modifiedCount} assigned, ${withNobody.modifiedCount} unassigned`;
}

export async function runMigrations() {
  for (const migration of [assigneesAreAList]) {
    const done = await migration().catch((error) => {
      // Loud, but never fatal: a failed migration must not take the API down with it.
      console.error(`Migration ${migration.name} failed:`, error);
      return null;
    });
    if (done) console.log(`Migration: ${done}`);
  }
}
