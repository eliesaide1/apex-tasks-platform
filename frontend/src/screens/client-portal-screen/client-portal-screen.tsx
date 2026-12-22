import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Send } from "lucide-react";
import { CreateMyRequest, GetFollowUpRecipients, GetMyRequests, SendFollowUp } from "@/Shared/SharedService";
import type { PortalRequest } from "@/Shared/Types";
import { formatShortDate } from "@/Shared/format";
import { useApiMutation } from "@/hooks/useApiMutation";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useMe } from "@/hooks/useAuth";
import { AP_Badge } from "@/components/AP_Badge";
import { AP_Button } from "@/components/AP_Button";
import { AP_Card } from "@/components/AP_Card";
import { AP_EmptyState } from "@/components/AP_EmptyState";
import { AP_PageHeader } from "@/components/AP_PageHeader";
import { AP_QueryState } from "@/components/AP_QueryState";
import { AP_Field } from "@/components/AP_Field";
import { AP_Input } from "@/components/AP_Input";
import { AP_Select } from "@/components/AP_Select";
import { AP_Textarea } from "@/components/AP_Textarea";

const TONE: Record<string, "slate" | "blue" | "amber" | "green"> = {
  Received: "slate",
  Planning: "blue",
  "In progress": "amber",
  "In review": "amber",
  Delivered: "green",
  Cancelled: "slate",
  "Awaiting review": "amber",
  Declined: "slate",
};

export default function ClientPortalScreen() {
  useDocumentTitle("My requests");
  const user = useMe();
  const q = useQuery({ queryKey: ["client", "requests"], queryFn: GetMyRequests });
  const requests = q.data ?? [];
  const open = requests.filter((r) => r.status !== "DONE" && r.status !== "CANCELLED");
  const closed = requests.filter((r) => r.status === "DONE" || r.status === "CANCELLED");

  return (
    <div className="max-w-3xl">
      <AP_PageHeader
        title="My requests"
        description={`Everything ${user.name.split(" ")[0]} has open with Apex, and how far along it is. Raise a new one, or use Follow up to ask about one you already have.`}
      />
      <NewRequest />
      <AP_QueryState isLoading={q.isLoading} error={q.error}>
        {requests.length === 0 ? (
          <AP_EmptyState title="Nothing open yet" description="Requests raised with Apex on your behalf will appear here." />
        ) : (
          <>
            {open.map((r) => (
              <RequestCard key={r.number} r={r} />
            ))}
            {closed.length > 0 && (
              <>
                <h2 className="mt-8 mb-2 text-sm font-semibold text-slate-500">Finished</h2>
                {closed.map((r) => (
                  <RequestCard key={r.number} r={r} />
                ))}
              </>
            )}
          </>
        )}
      </AP_QueryState>
    </div>
  );
}

/** Raising a request from the client's side. It waits for Apex to accept it. */
function NewRequest() {
  const [open, setOpen] = useState(false);
  const [raised, setRaised] = useState<number | null>(null);
  const create = useApiMutation((body: Record<string, unknown>) => CreateMyRequest(body), {
    invalidate: [["client", "requests"]],
    onSuccess: (res) => {
      setRaised(res.number);
      setOpen(false);
    },
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    create.mutate({
      title: String(fd.get("title") ?? "").trim(),
      description: String(fd.get("description") ?? "").trim(),
      priority: String(fd.get("priority") ?? "MEDIUM"),
    });
  }

  return (
    <AP_Card className="mb-6">
      <button type="button" onClick={() => { setOpen((v) => !v); setRaised(null); }} className="flex w-full items-center gap-2 px-5 py-3.5 text-sm font-semibold text-brand-700">
        <Plus className="size-4" /> New request
      </button>
      {raised !== null && !open && (
        <p className="border-t border-slate-100 px-5 py-3 text-sm text-emerald-700">
          Sent — it is #{raised}, and Apex has been notified. It appears below as <strong>Awaiting review</strong> until they accept it.
        </p>
      )}
      {open && (
        <form onSubmit={submit} className="space-y-4 border-t border-slate-100 px-5 py-4">
          <AP_Field label="What do you need?">
            <AP_Input name="title" required maxLength={200} placeholder="e.g. Add online booking to the website" />
          </AP_Field>
          <AP_Field label="Anything that would help" hint="Context, links, what it is for, when you need it.">
            <AP_Textarea name="description" rows={4} maxLength={5000} />
          </AP_Field>
          <AP_Field label="How urgent is it for you?" className="sm:max-w-56">
            <AP_Select name="priority" defaultValue="MEDIUM">
              <option value="LOW">Whenever suits</option>
              <option value="MEDIUM">Normal</option>
              <option value="HIGH">Soon, please</option>
            </AP_Select>
          </AP_Field>
          <p className="text-xs text-slate-500">Apex reviews every request before work starts. You will see it below either way.</p>
          <div className="flex gap-2">
            <AP_Button type="submit" disabled={create.isPending}>
              {create.isPending ? "Sending…" : "Send request"}
            </AP_Button>
            <AP_Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </AP_Button>
          </div>
        </form>
      )}
    </AP_Card>
  );
}

/** The header of an email, shown before it is written rather than after it is sent. */
function Addressed({ number }: { number: number }) {
  const q = useQuery({ queryKey: ["client", "recipients", number], queryFn: () => GetFollowUpRecipients(number) });
  if (q.isLoading) return <p className="text-xs text-slate-400">Checking who this reaches…</p>;
  if (q.error || !q.data) return null;
  const line = (list: { name: string; email: string }[]) =>
    list.length === 0 ? (
      <span className="text-slate-400">Nobody</span>
    ) : (
      // A standing copy is a mailbox with no person behind it, so there is no name to show.
      list.map((p) => (p.name ? `${p.name} <${p.email}>` : p.email)).join(", ")
    );
  const Row = ({ label, children }: { label: string; children: ReactNode }) => (
    <div className="flex gap-2">
      <span className="w-10 shrink-0 font-semibold text-slate-500">{label}</span>
      <span className="min-w-0 break-words text-slate-700">{children}</span>
    </div>
  );
  return (
    <div className="mb-3 space-y-1 rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs">
      <Row label="From">{`${q.data.from.name} <${q.data.from.email}>`}</Row>
      <Row label="To">{line(q.data.to)}</Row>
      <Row label="Cc">{line(q.data.cc)}</Row>
      <Row label="Bcc">{line(q.data.bcc)}</Row>
    </div>
  );
}

function RequestCard({ r }: { r: PortalRequest }) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const send = useApiMutation((message: string) => SendFollowUp(r.number, message), {
    invalidate: [["client", "requests"]],
    onSuccess: () => {
      setSent(true);
      setOpen(false);
    },
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const message = String(new FormData(form).get("message") ?? "").trim();
    if (message) send.mutate(message, { onSuccess: () => form.reset() });
  }

  // Shown as a fraction of the work rather than a percentage of a date: it is the one
  // measure that is true without quoting an internal estimate back at the client.
  const progress = r.tasksTotal > 0 ? Math.round((r.tasksDone / r.tasksTotal) * 100) : 0;

  return (
    <AP_Card className="mb-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">
            #{r.number} — {r.title}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Raised {formatShortDate(r.createdAt)}
            {r.dueDate && <> · due {formatShortDate(r.dueDate)}</>}
            {r.closedAt && <> · finished {formatShortDate(r.closedAt)}</>}
          </p>
        </div>
        <AP_Badge tone={TONE[r.stage] ?? "slate"}>{r.stage}</AP_Badge>
      </div>

      {r.description && <p className="mt-3 text-sm whitespace-pre-wrap text-slate-700">{r.description}</p>}

      {r.tasksTotal > 0 && (
        <div className="mt-4">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand-600" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {r.tasksDone} of {r.tasksTotal} pieces of work finished
          </p>
        </div>
      )}

      {r.followUps.length > 0 && (
        <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
          <p className="text-xs font-semibold text-slate-500">Your messages</p>
          {r.followUps.map((f, i) => (
            <div key={i} className="rounded-lg bg-slate-50 px-3 py-2">
              <p className="text-sm whitespace-pre-wrap text-slate-700">{f.body}</p>
              <p className="mt-1 text-[11px] text-slate-400">{formatShortDate(f.createdAt)}</p>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4">
        {r.approval === "PENDING" ? (
          <p className="text-xs text-slate-500">Apex has this and will come back to you. You can follow up once it is accepted.</p>
        ) : open ? (
          <form onSubmit={submit}>
            <Addressed number={r.number} />
            <AP_Textarea name="message" rows={3} required maxLength={5000} placeholder="What would you like to ask about this request?" autoFocus />
            <p className="mt-1 text-xs text-slate-500">Sent by email to the people above, and added to this request in the portal.</p>
            <div className="mt-2 flex gap-2">
              <AP_Button type="submit" size="sm" disabled={send.isPending}>
                {send.isPending ? "Sending…" : "Send"}
              </AP_Button>
              <AP_Button type="button" size="sm" variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </AP_Button>
            </div>
          </form>
        ) : (
          <div className="flex items-center gap-3">
            <AP_Button type="button" size="sm" variant="secondary" onClick={() => { setOpen(true); setSent(false); }}>
              <Send className="size-3.5" /> Follow up
            </AP_Button>
            {sent && <span className="text-xs font-medium text-emerald-700">Sent — the team has it.</span>}
          </div>
        )}
      </div>
    </AP_Card>
  );
}
