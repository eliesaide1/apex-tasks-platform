import { useState } from "react";
import { Link } from "react-router";
import { Pencil, Trash } from "lucide-react";
import { DeleteClient, UpdateClient } from "@/Shared/SharedService";
import { formValues, confirmAction } from "@/Shared/SharedFunctions";
import type { ClientRow } from "@/Shared/Types";
import { useApiMutation } from "@/hooks/useApiMutation";
import { CLIENT_KEYS } from "@/hooks/useClients";
import { AP_Badge } from "./AP_Badge";
import { AP_Button } from "./AP_Button";
import { AP_ClientFields } from "./AP_ClientFields";

/** One client in the list, with its workload, an edit form and delete. */
export function AP_ClientItem({ c }: { c: ClientRow }) {
  const [editing, setEditing] = useState(false);
  const update = useApiMutation((body: Record<string, unknown>) => UpdateClient(c.id, body), {
    invalidate: [...CLIENT_KEYS],
    onSuccess: () => setEditing(false),
  });
  const del = useApiMutation(() => DeleteClient(c.id), { invalidate: [...CLIENT_KEYS] });

  return (
    <li className="px-5 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="size-3 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">
            {c.name} {c.archived && <AP_Badge tone="slate">Archived</AP_Badge>}
          </p>
          <p className="text-xs text-slate-500">
            {c.openRequests} open / {c.totalRequests} total requests
            {c.description && <> · {c.description}</>}
          </p>
        </div>
        <Link to={`/tasks?show=all`} className="text-xs text-brand-700 hover:underline">
          View tasks
        </Link>
        <Link to={`/tasks/new?client=${c.id}`} className="text-xs text-brand-700 hover:underline">
          New request
        </Link>
        {/* Only while nothing points at them. Once a request does, archiving is the move:
            deleting would take the name off work that was really done for somebody. */}
        {c.totalRequests === 0 && (
          <button
            type="button"
            onClick={() => confirmAction({ title: `Remove ${c.name}?`, message: "They have no requests, so nothing is lost with them.", confirmLabel: "Remove", onConfirm: () => del.mutate(undefined) })}
            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
            aria-label={`Remove ${c.name}`}
          >
            <Trash className="size-4" />
          </button>
        )}
      </div>
      <div className="mt-2">
        <button type="button" onClick={() => setEditing((v) => !v)} className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
          <Pencil className="size-3" /> Edit
        </button>
        {editing && (
          <form
            className="mt-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              update.mutate(formValues(e.currentTarget));
            }}
          >
            <AP_ClientFields client={c} />
            <div className="mt-3 flex justify-end">
              <AP_Button type="submit" size="sm" disabled={update.isPending}>
                {update.isPending ? "Saving…" : "Save"}
              </AP_Button>
            </div>
          </form>
        )}
      </div>
    </li>
  );
}
