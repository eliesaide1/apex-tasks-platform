import { useState, type FormEvent } from "react";
import { Plus, RefreshCw } from "lucide-react";
import type { LeadStage } from "@/Shared/Types";
import { CreateLead } from "@/Shared/SharedService";
import { formValues } from "@/Shared/SharedFunctions";
import { useApiMutation } from "@/hooks/useApiMutation";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useLeads, LEAD_KEYS } from "@/hooks/useLeads";
import { useLookups } from "@/hooks/useLookups";
import { cn } from "@/Shared/format";
import { AP_Button } from "@/components/AP_Button";
import { AP_Card } from "@/components/AP_Card";
import { AP_CardHeader } from "@/components/AP_CardHeader";
import { AP_EmptyState } from "@/components/AP_EmptyState";
import { AP_Field } from "@/components/AP_Field";
import { AP_Input } from "@/components/AP_Input";
import { AP_LeadRow, LEAD_LABELS, LEAD_STAGES } from "@/components/AP_LeadRow";
import { AP_PageHeader } from "@/components/AP_PageHeader";
import { AP_QueryState } from "@/components/AP_QueryState";
import { AP_Select } from "@/components/AP_Select";
import { AP_Textarea } from "@/components/AP_Textarea";

export default function LeadsScreen() {
  useDocumentTitle("Sales");
  const [stage, setStage] = useState("");
  const [owner, setOwner] = useState("");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const { users } = useLookups();

  const q = useLeads({ stage: stage || undefined, owner: owner || undefined, search: search || undefined });
  const board = q.data;

  const create = useApiMutation((body: Record<string, unknown>) => CreateLead(body), {
    invalidate: [...LEAD_KEYS],
  });

  function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    create.mutate(formValues(form), {
      onSuccess: () => {
        form.reset();
        setAdding(false);
      },
    });
  }

  const leads = board?.leads ?? [];

  return (
    <div className="max-w-5xl">
      <AP_PageHeader
        title="Sales"
        count={board?.total}
        description={
          board?.scope === "all"
            ? "Every prospect across the sales team. Updates appear here within a few seconds of being ticked."
            : "The companies you are working through. Tick one as you contact it."
        }
      />

      {/* The pipeline at a glance, and a filter in the same click. */}
      {board && (
        <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-6">
          <button
            type="button"
            onClick={() => setStage("")}
            className={cn(
              "rounded-xl border px-3 py-2.5 text-left transition-colors",
              stage === "" ? "border-brand-600 bg-brand-50" : "border-slate-200 bg-white hover:border-slate-300",
            )}
          >
            <p className="text-lg font-bold text-slate-900">{board.total}</p>
            <p className="text-xs text-slate-500">All</p>
          </button>
          {LEAD_STAGES.map((s: LeadStage) => (
            <button
              key={s}
              type="button"
              onClick={() => setStage(stage === s ? "" : s)}
              className={cn(
                "rounded-xl border px-3 py-2.5 text-left transition-colors",
                stage === s ? "border-brand-600 bg-brand-50" : "border-slate-200 bg-white hover:border-slate-300",
              )}
            >
              <p className="text-lg font-bold text-slate-900">{board.byStage[s]}</p>
              <p className="text-xs text-slate-500">{LEAD_LABELS[s]}</p>
            </button>
          ))}
        </div>
      )}

      {board && board.wonRate !== null && (
        <p className="mb-5 text-xs text-slate-500">
          <span className="font-semibold text-brand-700">{board.wonRate}%</span> of decided prospects were won ·{" "}
          {board.open} still open
          {q.isFetching && (
            <span className="ml-2 inline-flex items-center gap-1 text-slate-400">
              <RefreshCw className="size-3 animate-spin" /> refreshing
            </span>
          )}
        </p>
      )}

      <AP_Card className="mb-5">
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="flex w-full items-center gap-2 px-5 py-3.5 text-sm font-semibold text-brand-700"
        >
          <Plus className="size-4" /> Add a company to contact
        </button>
        {adding && (
          <form onSubmit={onCreate} className="grid gap-3 border-t border-slate-100 px-5 py-4 sm:grid-cols-2">
            <AP_Field label="Company" className="sm:col-span-2">
              <AP_Input name="company" required maxLength={160} autoFocus placeholder="Who are you contacting?" />
            </AP_Field>
            <AP_Field label="Contact person">
              <AP_Input name="contactName" maxLength={120} />
            </AP_Field>
            <AP_Field label="Phone">
              <AP_Input name="phone" maxLength={60} />
            </AP_Field>
            <AP_Field label="Email">
              <AP_Input name="email" type="email" maxLength={160} />
            </AP_Field>
            {board?.canAssign && (
              <AP_Field label="Owner" hint="Leave blank to keep it yourself">
                <AP_Select name="owner" defaultValue="">
                  <option value="">Me</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </AP_Select>
              </AP_Field>
            )}
            <AP_Field label="Notes" className="sm:col-span-2">
              <AP_Textarea name="notes" rows={2} maxLength={2000} placeholder="Anything worth remembering before the call." />
            </AP_Field>
            <div className="flex justify-end sm:col-span-2">
              <AP_Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add to the list"}
              </AP_Button>
            </div>
          </form>
        )}
      </AP_Card>

      <AP_Card>
        <AP_CardHeader
          title={stage ? LEAD_LABELS[stage as LeadStage] : "All prospects"}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <AP_Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company or contact"
                className="w-full sm:w-56"
              />
              {board?.canAssign && (
                <AP_Select value={owner} onChange={(e) => setOwner(e.target.value)} className="w-44">
                  <option value="">Everyone</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </AP_Select>
              )}
            </div>
          }
        />
        <AP_QueryState isLoading={q.isLoading} error={q.error}>
          {leads.length === 0 ? (
            <AP_EmptyState
              title={search || stage || owner ? "Nothing matches that" : "No prospects yet"}
              description={
                search || stage || owner
                  ? "Clear the filters to see the whole list."
                  : "Add the companies you want to contact, then tick them off as you go."
              }
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {leads.map((lead) => (
                <AP_LeadRow key={lead.id} lead={lead} showOwner={board?.scope === "all"} />
              ))}
            </ul>
          )}
        </AP_QueryState>
      </AP_Card>
    </div>
  );
}
