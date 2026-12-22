import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { GetSettings, UpdateSettings } from "@/Shared/SharedService";
import type { PortalSettings } from "@/Shared/Types";
import { useApiMutation } from "@/hooks/useApiMutation";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { AP_Button } from "@/components/AP_Button";
import { AP_Card } from "@/components/AP_Card";
import { AP_CardHeader } from "@/components/AP_CardHeader";
import { AP_Input } from "@/components/AP_Input";
import { AP_PageHeader } from "@/components/AP_PageHeader";
import { AP_QueryState } from "@/components/AP_QueryState";

const EMPTY: PortalSettings = { clientFollowUpTo: [], clientFollowUpCc: [], clientFollowUpBcc: [] };

const LINES: { key: keyof PortalSettings; label: string; hint: string }[] = [
  { key: "clientFollowUpTo", label: "To", hint: "Addressed openly, alongside whoever is holding the work." },
  { key: "clientFollowUpCc", label: "Cc", hint: "Copied openly, alongside the approvers." },
  { key: "clientFollowUpBcc", label: "Bcc", hint: "Copied without the other recipients seeing it — but the client still sees this line before sending." },
];

export default function SettingsScreen() {
  useDocumentTitle("Settings");
  const q = useQuery({ queryKey: ["settings"], queryFn: GetSettings });
  const [draft, setDraft] = useState<PortalSettings>(EMPTY);
  const [saved, setSaved] = useState(false);

  // The saved value is the starting point; it arrives after the first render.
  useEffect(() => {
    if (q.data) setDraft(q.data);
  }, [q.data]);

  const save = useApiMutation((body: Record<string, unknown>) => UpdateSettings(body), {
    invalidate: [["settings"]],
    onSuccess: () => setSaved(true),
  });

  const edit = (key: keyof PortalSettings, list: string[]) => {
    setDraft((d) => ({ ...d, [key]: list }));
    setSaved(false);
  };

  return (
    <div className="max-w-2xl">
      <AP_PageHeader title="Settings" description="Portal-wide settings. Only the CEO and the CTO can change these." />
      <AP_Card>
        <AP_CardHeader
          title="Who else client follow-ups reach"
          description="Every follow-up already reaches whoever is holding the work (To) and the approvers (Cc). These are addresses added to those lines — a shared mailbox, say, which belongs to nobody and so cannot be worked out from the request."
        />
        <AP_QueryState isLoading={q.isLoading} error={q.error}>
          <div className="space-y-5 px-5 pb-5">
            {LINES.map((line) => (
              <AddressLine
                key={line.key}
                label={line.label}
                hint={line.hint}
                list={draft[line.key]}
                onChange={(list) => edit(line.key, list)}
              />
            ))}

            <div className="flex items-center gap-3 border-t border-slate-100 pt-4">
              <AP_Button type="button" disabled={save.isPending} onClick={() => save.mutate({ ...draft })}>
                {save.isPending ? "Saving…" : "Save"}
              </AP_Button>
              {saved && <span className="text-sm font-medium text-emerald-700">Saved. It applies to the next follow-up.</span>}
            </div>
            <p className="text-xs text-slate-500">
              Clients are shown the whole header — From, To, Cc and Bcc — before they write, so nothing added here is a silent copy. An
              address already on the message as somebody's account is skipped rather than listed twice.
            </p>
          </div>
        </AP_QueryState>
      </AP_Card>
    </div>
  );
}

function AddressLine({
  label,
  hint,
  list,
  onChange,
}: {
  label: string;
  hint: string;
  list: string[];
  onChange: (list: string[]) => void;
}) {
  const [adding, setAdding] = useState("");

  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = adding.trim().toLowerCase();
    setAdding("");
    if (!value || list.includes(value)) return;
    onChange([...list, value]);
  }

  return (
    <div>
      <p className="text-sm font-semibold text-slate-800">{label}</p>
      <p className="mb-2 text-xs text-slate-500">{hint}</p>
      {list.length === 0 ? (
        <p className="text-sm text-slate-400">Nobody extra.</p>
      ) : (
        <ul className="mb-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {list.map((email) => (
            <li key={email} className="flex items-center gap-3 px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm text-slate-700">{email}</span>
              <button
                type="button"
                onClick={() => onChange(list.filter((e) => e !== email))}
                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                aria-label={`Remove ${email} from ${label}`}
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-wrap items-center gap-2">
        <AP_Input
          type="email"
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
          placeholder="name@apexlb.tech"
          className="w-64 py-1.5"
          aria-label={`Address to add to ${label}`}
        />
        <AP_Button type="submit" size="sm" variant="secondary">
          <Plus className="size-3.5" /> Add to {label}
        </AP_Button>
      </form>
    </div>
  );
}
