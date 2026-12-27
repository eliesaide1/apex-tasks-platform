import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { GetAdminUsers, GetSettings, UpdateSettings } from "@/Shared/SharedService";
import { TASK_STATUSES, TASK_STATUS_LABELS, type TaskStatus } from "@/Shared/constants";
import { AP_Checkbox } from "@/components/AP_Checkbox";
import type { AdminUser, PortalSettings } from "@/Shared/Types";
import { useApiMutation } from "@/hooks/useApiMutation";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { AP_Button } from "@/components/AP_Button";
import { AP_Card } from "@/components/AP_Card";
import { AP_CardHeader } from "@/components/AP_CardHeader";
import { AP_Input } from "@/components/AP_Input";
import { AP_PageHeader } from "@/components/AP_PageHeader";
import { AP_QueryState } from "@/components/AP_QueryState";

const EMPTY: PortalSettings = { clientFollowUpTo: [], clientFollowUpCc: [], clientFollowUpBcc: [], taskStatusEmails: [] };

const LINES: { key: keyof PortalSettings; label: string; hint: string }[] = [
  { key: "clientFollowUpTo", label: "To", hint: "Addressed openly, alongside whoever is holding the work." },
  { key: "clientFollowUpCc", label: "Cc", hint: "Copied openly, alongside the approvers." },
  { key: "clientFollowUpBcc", label: "Bcc", hint: "Copied without the other recipients seeing it — but the client still sees this line before sending." },
];

export default function SettingsScreen() {
  useDocumentTitle("Settings");
  const q = useQuery({ queryKey: ["settings"], queryFn: GetSettings });
  // The people to search. This screen is admins-only, which is the one place colleagues'
  // addresses are already listed, so nothing new is exposed by offering them here.
  const people = useQuery({ queryKey: ["admin", "users"], queryFn: GetAdminUsers });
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
      <AP_Card className="mb-6">
        <AP_CardHeader
          title="When a task moves"
          description="The CEO and the CTO are emailed whenever somebody moves a task into one of these. By status rather than by person, so anybody who joins is covered from their first day without being added to a list."
        />
        <div className="space-y-2 px-5 pb-5">
          {TASK_STATUSES.map((status) => (
            <div key={status}>
              <AP_Checkbox
                label={TASK_STATUS_LABELS[status as TaskStatus]}
                checked={draft.taskStatusEmails.includes(status)}
                onChange={(e) => {
                  const next = e.target.checked
                    ? [...draft.taskStatusEmails, status]
                    : draft.taskStatusEmails.filter((s) => s !== status);
                  setDraft((d) => ({ ...d, taskStatusEmails: next }));
                  setSaved(false);
                }}
              />
            </div>
          ))}
          <p className="pt-1 text-xs text-slate-500">
            Whoever made the change is left off their own email. With a lot of work in flight, “In progress” is the one that arrives most —
            untick it here rather than filtering it in your inbox.
          </p>
        </div>
      </AP_Card>

      <AP_Card>
        <AP_CardHeader
          title="Who else client follow-ups reach"
          description="Every follow-up already reaches whoever is holding the work (To) and the approvers (Cc). These are addresses added to those lines — a shared mailbox, say, which belongs to nobody and so cannot be worked out from the request. They apply to every client's correspondence, whichever team the work sits with: an address here will see the Technology threads as well as the Sales ones."
        />
        <AP_QueryState isLoading={q.isLoading} error={q.error}>
          <div className="space-y-5 px-5 pb-5">
            {LINES.map((line) => (
              <AddressLine
                key={line.key}
                label={line.label}
                hint={line.hint}
                list={draft[line.key]}
                people={people.data?.users ?? []}
                onChange={(list) => edit(line.key, list)}
              />
            ))}

            <p className="text-xs text-slate-500">
              Clients are shown the whole header — From, To, Cc and Bcc — before they write, so nothing added here is a silent copy. An
              address already on the message as somebody's account is skipped rather than listed twice.
            </p>
          </div>
        </AP_QueryState>
      </AP_Card>

      {/* One save for the page: both cards are edits to the same settings, and a button
          per card would make that look like two separate things to remember. */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <AP_Button type="button" disabled={save.isPending} onClick={() => save.mutate({ ...draft })}>
          {save.isPending ? "Saving…" : "Save settings"}
        </AP_Button>
        {saved && <span className="text-sm font-medium text-emerald-700">Saved. It applies from the next change.</span>}
      </div>
    </div>
  );
}

function AddressLine({
  label,
  hint,
  list,
  people,
  onChange,
}: {
  label: string;
  hint: string;
  list: string[];
  people: AdminUser[];
  onChange: (list: string[]) => void;
}) {
  const [adding, setAdding] = useState("");

  const typed = adding.trim().toLowerCase();
  // Who you could mean. Client accounts are left out on purpose — these lines are about
  // who inside Apex sees a client's message, and putting a client on one would send it
  // back to them. An address that belongs to nobody can still be typed in full, which is
  // the point of the shared mailboxes this list mostly exists for.
  const matches = typed
    ? people
        .filter((p) => p.active && p.role !== "CLIENT" && !list.includes(p.email.toLowerCase()))
        .filter((p) => p.name.toLowerCase().includes(typed) || p.email.toLowerCase().includes(typed))
        .slice(0, 6)
    : [];

  const push = (email: string) => {
    const value = email.trim().toLowerCase();
    setAdding("");
    if (!value || list.includes(value)) return;
    onChange([...list, value]);
  };

  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Enter takes the one person you are obviously pointing at; otherwise it takes what
    // was typed, so an address with no account behind it is still addable.
    push(matches.length === 1 ? matches[0]!.email : adding);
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
      <form onSubmit={add} className="relative flex flex-wrap items-start gap-2">
        <div className="relative w-full sm:w-64">
          <AP_Input
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            placeholder="Search a name, or type an address"
            className="w-full py-1.5"
            autoComplete="off"
            aria-label={`Add somebody to ${label}`}
          />
          {matches.length > 0 && (
            <ul className="absolute top-full right-0 left-0 z-20 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
              {matches.map((p) => (
                <li key={p.id}>
                  {/* Mousedown rather than click: the input blurring first would close
                      this list before the click ever landed. */}
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      push(p.email);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-800">{p.name}</span>
                      <span className="block truncate text-xs text-slate-500">{p.email}</span>
                    </span>
                    <span className="shrink-0 text-[10px] font-semibold tracking-wide text-slate-400 uppercase">{p.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <AP_Button type="submit" size="sm" variant="secondary">
          <Plus className="size-3.5" /> Add to {label}
        </AP_Button>
      </form>
    </div>
  );
}
