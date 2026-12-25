import { Check, Mail, Phone, Trash2, Undo2 } from "lucide-react";
import type { Lead, LeadStage } from "@/Shared/Types";
import { DeleteLead, SetLeadStage } from "@/Shared/SharedService";
import { useApiMutation } from "@/hooks/useApiMutation";
import { LEAD_KEYS } from "@/hooks/useLeads";
import { cn } from "@/Shared/format";
import { AP_Badge, type BadgeTone } from "./AP_Badge";
import { AP_Button } from "./AP_Button";

export const LEAD_STAGES: LeadStage[] = ["TO_CONTACT", "CONTACTED", "LEAD", "WON", "LOST"];

export const LEAD_LABELS: Record<LeadStage, string> = {
  TO_CONTACT: "To contact",
  CONTACTED: "Contacted",
  LEAD: "Lead",
  WON: "Won",
  LOST: "Lost",
};

const TONES: Record<LeadStage, BadgeTone> = {
  TO_CONTACT: "slate",
  CONTACTED: "amber",
  LEAD: "blue",
  WON: "green",
  LOST: "red",
};

/** The next stage along, or null once a prospect is closed. */
function nextStage(stage: LeadStage): LeadStage | null {
  if (stage === "TO_CONTACT") return "CONTACTED";
  if (stage === "CONTACTED") return "LEAD";
  if (stage === "LEAD") return "WON";
  return null;
}

const NEXT_LABEL: Partial<Record<LeadStage, string>> = {
  TO_CONTACT: "Mark contacted",
  CONTACTED: "Turned into a lead",
  LEAD: "Won",
};

/** "3 d ago" / "today" — how long since anyone touched this prospect. */
function since(iso: string | null) {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} d ago`;
}

export function AP_LeadRow({ lead, showOwner }: { lead: Lead; showOwner: boolean }) {
  const move = useApiMutation((stage: string) => SetLeadStage(lead.id, stage), { invalidate: [...LEAD_KEYS] });
  const remove = useApiMutation(() => DeleteLead(lead.id), { invalidate: [...LEAD_KEYS] });
  const busy = move.isPending || remove.isPending;
  const next = nextStage(lead.stage);
  const closed = lead.stage === "WON" || lead.stage === "LOST";
  const touched = since(lead.lastContactedAt);

  return (
    <li className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5", closed && "opacity-70")}>
      {/* The tick itself: one click moves it along, which is the whole interaction. */}
      <button
        type="button"
        disabled={busy || !next}
        title={next ? NEXT_LABEL[lead.stage] : "Already closed"}
        onClick={() => next && move.mutate(next)}
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded border transition-colors",
          lead.stage === "TO_CONTACT"
            ? "border-slate-300 hover:border-brand-600 hover:bg-brand-50"
            : "border-brand-600 bg-brand-600 text-white",
          !next && "cursor-not-allowed opacity-60",
        )}
      >
        {lead.stage !== "TO_CONTACT" && <Check className="size-3.5" />}
      </button>

      <div className="min-w-0 flex-1 sm:min-w-48">
        <p className="text-sm font-semibold text-slate-900">{lead.company}</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
          {lead.contactName && <span>{lead.contactName}</span>}
          {lead.phone && (
            <a href={`tel:${lead.phone}`} className="inline-flex items-center gap-1 hover:text-brand-700">
              <Phone className="size-3" /> {lead.phone}
            </a>
          )}
          {lead.email && (
            <a href={`mailto:${lead.email}`} className="inline-flex items-center gap-1 hover:text-brand-700">
              <Mail className="size-3" /> {lead.email}
            </a>
          )}
          {touched && <span title="Last moved along">· {touched}</span>}
        </p>
        {lead.notes && <p className="mt-1 text-xs text-slate-600">{lead.notes}</p>}
      </div>

      {showOwner && <span className="text-xs text-slate-500">{lead.owner?.name ?? "Unassigned"}</span>}

      <AP_Badge tone={TONES[lead.stage]}>{LEAD_LABELS[lead.stage]}</AP_Badge>

      <div className="flex items-center gap-1.5">
        {next && (
          <AP_Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => move.mutate(next)}>
            {NEXT_LABEL[lead.stage]}
          </AP_Button>
        )}
        {/* Lost is always reachable: most prospects end here, and it shouldn't need a menu. */}
        {!closed && (
          <AP_Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => move.mutate("LOST")}>
            Not interested
          </AP_Button>
        )}
        {closed && (
          <AP_Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            title="Put it back in the pipeline"
            onClick={() => move.mutate("CONTACTED")}
          >
            <Undo2 className="size-3.5" /> Reopen
          </AP_Button>
        )}
        <button
          type="button"
          disabled={busy}
          title="Remove from the list"
          onClick={() => remove.mutate(undefined)}
          className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>
    </li>
  );
}
