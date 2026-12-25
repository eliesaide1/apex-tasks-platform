import { ArrowDown, ArrowUp } from "lucide-react";
import { SetOrgManager, SetOrgOrder } from "@/Shared/SharedService";
import type { OrgPerson } from "@/Shared/Types";
import { useApiMutation } from "@/hooks/useApiMutation";
import { AP_Button } from "./AP_Button";
import { AP_Field } from "./AP_Field";
import { AP_Modal } from "./AP_Modal";
import { AP_Select } from "./AP_Select";

/**
 * Arranging one person on the chart.
 *
 * Opened from the chart rather than from the account screen, because looking at the chart
 * is when you notice somebody is in the wrong place, and being sent elsewhere to fix it
 * is how a chart stays wrong.
 *
 * Two things can be changed, and they are different kinds of thing. Who somebody reports
 * to is a fact about the company and is stored as such — the same field the account form
 * edits. Where they sit among their peers is only about the drawing, and is sent as the
 * whole row in its new order rather than a number per card, so the result is whatever the
 * chart showed rather than an argument between people about their own positions.
 */
export function AP_OrgEditor({
  person,
  people,
  onClose,
  onSaved,
}: {
  person: OrgPerson | null;
  people: OrgPerson[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const move = useApiMutation((manager: string | null) => SetOrgManager(person!.id, manager), {
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  const reorder = useApiMutation((ids: string[]) => SetOrgOrder(ids), { onSuccess: onSaved });

  if (!person) return null;

  // Anybody they could report to: not themselves, and nobody who already reports to them,
  // since a chart that loops is not a chart. The server refuses it too — this is so the
  // option is never offered rather than offered and rejected.
  const descendants = new Set<string>();
  const walk = (id: string) => {
    for (const p of people.filter((x) => x.managerId === id)) {
      if (descendants.has(p.id)) continue;
      descendants.add(p.id);
      walk(p.id);
    }
  };
  walk(person.id);
  const candidates = people.filter((p) => p.id !== person.id && !descendants.has(p.id));

  const siblings = people
    .filter((p) => p.managerId === person.managerId)
    .sort((a, b) => a.orgOrder - b.orgOrder || a.name.localeCompare(b.name));
  const at = siblings.findIndex((p) => p.id === person.id);

  const shift = (by: number) => {
    const next = [...siblings];
    const [moved] = next.splice(at, 1);
    next.splice(at + by, 0, moved!);
    reorder.mutate(next.map((p) => p.id));
  };

  const busy = move.isPending || reorder.isPending;

  return (
    <AP_Modal open={!!person} onClose={onClose} title={`Where ${person.name} sits`}>
      <div className="space-y-4">
        <AP_Field label="Reports to" hint="Moving somebody takes everyone under them along.">
          <AP_Select
            defaultValue={person.managerId ?? ""}
            disabled={busy}
            onChange={(e) => move.mutate(e.target.value || null)}
          >
            <option value="">— Nobody (top of the chart)</option>
            {candidates.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.title}
              </option>
            ))}
          </AP_Select>
        </AP_Field>

        <div>
          <p className="text-sm font-medium text-slate-700">Among the others at this level</p>
          <p className="mt-0.5 mb-2 text-xs text-slate-500">
            {siblings.length <= 1 ? "Nobody else sits beside them." : `${at + 1} of ${siblings.length}, left to right.`}
          </p>
          {siblings.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <AP_Button type="button" size="sm" variant="secondary" disabled={busy || at === 0} onClick={() => shift(-1)}>
                <ArrowUp className="size-3.5" /> Move earlier
              </AP_Button>
              <AP_Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy || at === siblings.length - 1}
                onClick={() => shift(1)}
              >
                <ArrowDown className="size-3.5" /> Move later
              </AP_Button>
              {reorder.isPending && <span className="text-xs text-slate-400">Saving…</span>}
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-3">
          <AP_Button type="button" variant="secondary" onClick={onClose}>
            Done
          </AP_Button>
        </div>
      </div>
    </AP_Modal>
  );
}
