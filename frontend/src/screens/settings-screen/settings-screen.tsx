import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { GetSettings, UpdateSettings } from "@/Shared/SharedService";
import { useApiMutation } from "@/hooks/useApiMutation";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { AP_Button } from "@/components/AP_Button";
import { AP_Card } from "@/components/AP_Card";
import { AP_CardHeader } from "@/components/AP_CardHeader";
import { AP_Input } from "@/components/AP_Input";
import { AP_PageHeader } from "@/components/AP_PageHeader";
import { AP_QueryState } from "@/components/AP_QueryState";

export default function SettingsScreen() {
  useDocumentTitle("Settings");
  const q = useQuery({ queryKey: ["settings"], queryFn: GetSettings });
  const [cc, setCc] = useState<string[]>([]);
  const [adding, setAdding] = useState("");
  const [saved, setSaved] = useState(false);

  // The saved value is the starting point; it arrives after the first render.
  useEffect(() => {
    if (q.data) setCc(q.data.clientFollowUpCc);
  }, [q.data]);

  const save = useApiMutation((body: Record<string, unknown>) => UpdateSettings(body), {
    invalidate: [["settings"]],
    onSuccess: () => setSaved(true),
  });

  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = adding.trim().toLowerCase();
    if (!value || cc.includes(value)) return setAdding("");
    setCc([...cc, value]);
    setAdding("");
    setSaved(false);
  }

  return (
    <div className="max-w-2xl">
      <AP_PageHeader title="Settings" description="Portal-wide settings. Only the CEO and the CTO can change these." />
      <AP_Card>
        <AP_CardHeader
          title="Copy on client follow-ups"
          description="Addresses copied on every message a client sends from their portal, on top of the people the request already reaches — whoever holds the work, and the approvers."
        />
        <AP_QueryState isLoading={q.isLoading} error={q.error}>
          <div className="px-5 pb-5">
            {cc.length === 0 ? (
              <p className="text-sm text-slate-500">
                Nobody is copied. Follow-ups still reach the people working on the request and the approvers.
              </p>
            ) : (
              <ul className="mb-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {cc.map((email) => (
                  <li key={email} className="flex items-center gap-3 px-3 py-2">
                    <span className="min-w-0 flex-1 truncate text-sm text-slate-700">{email}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setCc(cc.filter((e) => e !== email));
                        setSaved(false);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      aria-label={`Remove ${email}`}
                    >
                      <X className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={add} className="mt-3 flex flex-wrap items-center gap-2">
              <AP_Input
                type="email"
                value={adding}
                onChange={(e) => setAdding(e.target.value)}
                placeholder="name@apexlb.tech"
                className="w-64 py-1.5"
                aria-label="Address to copy"
              />
              <AP_Button type="submit" size="sm" variant="secondary">
                <Plus className="size-3.5" /> Add
              </AP_Button>
            </form>

            <div className="mt-5 flex items-center gap-3">
              <AP_Button type="button" disabled={save.isPending} onClick={() => save.mutate({ clientFollowUpCc: cc })}>
                {save.isPending ? "Saving…" : "Save"}
              </AP_Button>
              {saved && <span className="text-sm font-medium text-emerald-700">Saved. Clients see this list before they send.</span>}
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Clients are shown exactly who a follow-up reaches — From, To, Cc and Bcc — before they write it, so anything added here is
              visible to them rather than a silent copy.
            </p>
          </div>
        </AP_QueryState>
      </AP_Card>
    </div>
  );
}
