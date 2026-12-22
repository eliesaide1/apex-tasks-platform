// Clients: who the work is for. Managing them is for admins — the CEO and the CTO —
// because a client list is commercial, not operational. Reading one is not: every screen
// that shows a request shows whose it is, so the names reach everybody through
// `getLookups`, which is a different thing from being allowed to edit them.
import { z } from "zod";
import { Client, Project, Request, type UserDoc } from "../../Model";
import { isId } from "../../Infrastructure/Database/database";
import { HttpError, badRequest, notFound } from "../Common/errors";
import { parse, zRef, zText } from "../Common/validation";
import { logActivity } from "../Common/activity";

const clientInput = z.object({
  name: z.string().trim().min(1, "Name is required.").max(80),
  description: zText(1000),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a color.").default("#0b1e2c"),
  archived: z.coerce.boolean().default(false),
  defaultProject: zRef,
});

/** Names are how people recognise a client, so two the same would make the list useless. */
async function validate(body: z.infer<typeof clientInput>, exceptId?: string) {
  if (body.defaultProject && !(await Project.exists({ _id: body.defaultProject }))) throw badRequest("Choose a valid project.");
  const taken = await Client.findOne({ name: body.name }).collation({ locale: "en", strength: 2 }).select("_id");
  if (taken && String(taken._id) !== exceptId) throw new HttpError(409, `${body.name} is already a client.`);
}

/** The admin list, with how much work each client is carrying. */
export async function listClients() {
  const [clients, counts] = await Promise.all([
    Client.find().sort({ archived: 1, name: 1 }).lean(),
    Request.aggregate<{ _id: unknown; total: number; open: number }>([
      {
        $group: {
          _id: "$client",
          total: { $sum: 1 },
          open: { $sum: { $cond: [{ $in: ["$status", ["DONE", "CANCELLED"]] }, 0, 1] } },
        },
      },
    ]),
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c]));
  return {
    clients: clients.map((c) => ({
      id: String(c._id),
      name: c.name,
      color: c.color,
      description: c.description ?? null,
      archived: c.archived,
      defaultProject: c.defaultProject ? String(c.defaultProject) : null,
      openRequests: byId.get(String(c._id))?.open ?? 0,
      totalRequests: byId.get(String(c._id))?.total ?? 0,
    })),
    // Requests raised before clients existed. Shown so the gap is visible rather than
    // silently rounded away: they are real work and they belong to somebody.
    unassigned: byId.get("null")?.total ?? byId.get("undefined")?.total ?? 0,
  };
}

export async function createClient(user: UserDoc, input: unknown) {
  const body = parse(clientInput, input);
  await validate(body);
  const c = await Client.create(body);
  await logActivity({ actor: user.id, entity: "Client", entityId: c.id, action: "created", summary: `added the client ${c.name}`, link: "/admin/clients" });
  return { id: c.id };
}

export async function updateClient(user: UserDoc, id: string, input: unknown) {
  if (!isId(id)) throw notFound("Client not found.");
  const c = await Client.findById(id);
  if (!c) throw notFound("Client not found.");
  const body = parse(clientInput, input);
  await validate(body, c.id);
  const renamed = c.name !== body.name ? ` (was ${c.name})` : "";
  c.set(body);
  await c.save();
  await logActivity({ actor: user.id, entity: "Client", entityId: c.id, action: "updated", summary: `updated the client ${c.name}${renamed}`, link: "/admin/clients" });
}

/** A client with requests can only be archived: deleting it would orphan their history. */
export async function deleteClient(user: UserDoc, id: string) {
  if (!isId(id)) throw notFound("Client not found.");
  const c = await Client.findById(id);
  if (!c) throw notFound("Client not found.");
  if (await Request.exists({ client: c._id })) throw badRequest("This client has requests; archive it instead.");
  await c.deleteOne();
  await logActivity({ actor: user.id, entity: "Client", entityId: c.id, action: "deleted", summary: `removed the client ${c.name}` });
}
