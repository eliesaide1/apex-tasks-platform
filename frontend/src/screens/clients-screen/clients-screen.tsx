import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { CreateClient } from "@/Shared/SharedService";
import { CLIENT_KEYS, useClients } from "@/hooks/useClients";
import { formValues } from "@/Shared/SharedFunctions";
import { useApiMutation } from "@/hooks/useApiMutation";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { AP_Button } from "@/components/AP_Button";
import { AP_Card } from "@/components/AP_Card";
import { AP_CardHeader } from "@/components/AP_CardHeader";
import { AP_ClientFields } from "@/components/AP_ClientFields";
import { AP_ClientItem } from "@/components/AP_ClientItem";
import { AP_EmptyState } from "@/components/AP_EmptyState";
import { AP_PageHeader } from "@/components/AP_PageHeader";
import { AP_QueryState } from "@/components/AP_QueryState";

export default function ClientsScreen() {
  useDocumentTitle("Clients");
  const q = useClients();
  const [creating, setCreating] = useState(false);
  const create = useApiMutation((body: Record<string, unknown>) => CreateClient(body), {
    invalidate: [...CLIENT_KEYS],
    onSuccess: () => setCreating(false),
  });

  function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    create.mutate(formValues(form), { onSuccess: () => form.reset() });
  }

  const clients = q.data?.clients ?? [];
  const unassigned = q.data?.unassigned ?? 0;

  return (
    <div className="max-w-5xl">
      <AP_PageHeader
        title="Clients"
        count={q.data ? clients.length : undefined}
        description="Who the work is for. Every request names one — including our own work, which goes to APTasksBugs or APTasksProducts."
      />

      <AP_Card className="mb-6">
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="flex w-full items-center gap-2 px-5 py-3.5 text-sm font-semibold text-brand-700"
        >
          <Plus className="size-4" /> New client
        </button>
        {creating && (
          <form onSubmit={onCreate} className="border-t border-slate-100 px-5 py-4">
            <AP_ClientFields />
            <div className="mt-3 flex justify-end">
              <AP_Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add client"}
              </AP_Button>
            </div>
          </form>
        )}
      </AP_Card>

      <AP_Card>
        <AP_CardHeader title="All clients" />
        <AP_QueryState isLoading={q.isLoading} error={q.error}>
          {clients.length === 0 ? (
            <AP_EmptyState title="No clients yet" description="Add one to start filing requests against it." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {clients.map((c) => (
                <AP_ClientItem key={c.id} c={c} />
              ))}
            </ul>
          )}
        </AP_QueryState>
        {/* Requests raised before clients existed. Said plainly rather than hidden: they
            are real work, and somebody has to decide whose. */}
        {unassigned > 0 && (
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            {unassigned} request{unassigned === 1 ? "" : "s"} {unassigned === 1 ? "has" : "have"} no client yet — open one and use Edit to give it one.
          </p>
        )}
      </AP_Card>
    </div>
  );
}
