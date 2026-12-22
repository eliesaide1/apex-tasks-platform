import type { ClientRow } from "@/Shared/Types";
import { useLookups } from "@/hooks/useLookups";
import { AP_Select } from "./AP_Select";
import { AP_Checkbox } from "./AP_Checkbox";
import { AP_Field } from "./AP_Field";
import { AP_Input } from "./AP_Input";
import { AP_Textarea } from "./AP_Textarea";

/** The create and edit forms are the same fields, so they are written once. */
export function AP_ClientFields({ client }: { client?: ClientRow }) {
  const { projects } = useLookups();
  return (
    <div className="grid gap-3 sm:grid-cols-6">
      <AP_Field label="Name" className="sm:col-span-4">
        <AP_Input name="name" required maxLength={80} defaultValue={client?.name ?? ""} placeholder="e.g. VIA Barber House" />
      </AP_Field>
      <AP_Field label="Colour" className="sm:col-span-2">
        <AP_Input name="color" type="color" defaultValue={client?.color ?? "#0b1e2c"} />
      </AP_Field>
      <AP_Field label="Requests from their portal land in" hint="They cannot choose a team; an approver re-files it if needed." className="sm:col-span-6">
        <AP_Select name="defaultProject" defaultValue={client?.defaultProject ?? ""}>
          <option value="">— The first project, until you pick one</option>
          {projects
            .filter((p) => !p.archived)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} – {p.name}
              </option>
            ))}
        </AP_Select>
      </AP_Field>
      <AP_Field label="Description" className="sm:col-span-6">
        <AP_Textarea name="description" rows={2} defaultValue={client?.description ?? ""} placeholder="What this client is, in a line." />
      </AP_Field>
      {client && (
        <div className="sm:col-span-6">
          <AP_Checkbox name="archived" label="Archived — keeps their history, takes the name out of new requests" defaultChecked={client.archived} />
        </div>
      )}
    </div>
  );
}
