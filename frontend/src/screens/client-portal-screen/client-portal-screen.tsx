import { useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Paperclip, Plus, Send, X } from "lucide-react";
import {
  ClientMessageFileUrl,
  CreateMyRequest,
  GetFollowUpRecipients,
  GetMyRequests,
  SendFollowUp,
  UploadClientMessageFile,
} from "@/Shared/SharedService";
import type { MessageKind, PortalRequest } from "@/Shared/Types";
import { formatShortDate } from "@/Shared/format";
import { useApiMutation } from "@/hooks/useApiMutation";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useMe } from "@/hooks/useAuth";
import { AP_Badge } from "@/components/AP_Badge";
import { AP_Button } from "@/components/AP_Button";
import { AP_Card } from "@/components/AP_Card";
import { AP_Checkbox } from "@/components/AP_Checkbox";
import { AP_EmptyState } from "@/components/AP_EmptyState";
import { AP_Field } from "@/components/AP_Field";
import { AP_Input } from "@/components/AP_Input";
import { AP_MessageBody } from "@/components/AP_MessageBody";
import { AP_MessageFiles } from "@/components/AP_MessageFiles";
import { AP_RichText } from "@/components/AP_RichText";
import { AP_Modal } from "@/components/AP_Modal";
import { AP_PageHeader } from "@/components/AP_PageHeader";
import { AP_QueryState } from "@/components/AP_QueryState";
import { AP_Select } from "@/components/AP_Select";
import { AP_Textarea } from "@/components/AP_Textarea";

const TONE: Record<string, "slate" | "blue" | "amber" | "green"> = {
  Received: "slate",
  "Awaiting review": "amber",
  Planning: "blue",
  "In progress": "amber",
  "In review": "amber",
  Delivered: "green",
  Cancelled: "slate",
  Declined: "slate",
};

const FROM_CLIENT = new Set<MessageKind>(["CLIENT_EMAIL", "CLIENT_REPLY", "CLIENT_REMINDER"]);
/** Everything sent either way on a request — what the row counts and the modal lists. */
const files = (r: PortalRequest) => r.followUps.reduce((n, m) => n + m.attachments.length, 0);

/** Whether anything was actually written, once the markup is taken away. */
const hasWords = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim().length > 0;

const MESSAGE_LABEL: Record<MessageKind, string> = {
  NOTE: "Note",
  CLIENT_EMAIL: "You wrote",
  CLIENT_REPLY: "You replied",
  CLIENT_REMINDER: "You chased this",
  APEX_REPLY: "Apex replied",
};

export default function ClientPortalScreen() {
  useDocumentTitle("My requests");
  const user = useMe();
  const q = useQuery({ queryKey: ["client", "requests"], queryFn: GetMyRequests });
  const [openNumber, setOpenNumber] = useState<number | null>(null);

  const requests = q.data ?? [];
  const live = requests.filter((r) => r.status !== "DONE" && r.status !== "CANCELLED");
  const finished = requests.filter((r) => r.status === "DONE" || r.status === "CANCELLED");
  const open = requests.find((r) => r.number === openNumber) ?? null;

  return (
    <div className="max-w-3xl">
      <AP_PageHeader
        title="My requests"
        description={`Everything ${user.name.split(" ")[0]} has open with Apex. Open one to see where it stands and what has been said about it.`}
      />
      <NewRequest />
      <AP_QueryState isLoading={q.isLoading} error={q.error}>
        {requests.length === 0 ? (
          <AP_EmptyState title="Nothing open yet" description="Raise a request above, or ask Apex to file one for you." />
        ) : (
          <>
            <Rows requests={live} onOpen={setOpenNumber} />
            {finished.length > 0 && (
              <>
                <h2 className="mt-8 mb-2 text-sm font-semibold text-slate-500">Finished</h2>
                <Rows requests={finished} onOpen={setOpenNumber} />
              </>
            )}
          </>
        )}
      </AP_QueryState>

      <AP_Modal open={!!open} onClose={() => setOpenNumber(null)} title={open ? `#${open.number} — ${open.title}` : ""} wide>
        {open && <RequestDetail r={open} />}
      </AP_Modal>
    </div>
  );
}

/** One line per request: what it is, where it stands, whether anyone is waiting. */
function Rows({ requests, onOpen }: { requests: PortalRequest[]; onOpen: (n: number) => void }) {
  return (
    <AP_Card>
      <ul className="divide-y divide-slate-100">
        {requests.map((r) => {
          const last = r.followUps[r.followUps.length - 1];
          const waiting = last && FROM_CLIENT.has(last.kind);
          return (
            <li key={r.number}>
              <button
                type="button"
                onClick={() => onOpen(r.number)}
                className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-slate-50"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900">
                    #{r.number} — {r.title}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    Raised {formatShortDate(r.createdAt)}
                    {r.dueDate && <> · due {formatShortDate(r.dueDate)}</>}
                    {r.tasksTotal > 0 && <> · {r.tasksDone} of {r.tasksTotal} done</>}
                    {r.followUps.length > 0 && <> · {r.followUps.length} message{r.followUps.length === 1 ? "" : "s"}</>}
                    {files(r) > 0 && <> · {files(r)} file{files(r) === 1 ? "" : "s"}</>}
                  </span>
                </span>
                {/* Said on the row, because "did anyone answer me?" is the question this
                    screen exists to answer and it should not need a click. */}
                {waiting && <AP_Badge tone="amber">Awaiting Apex</AP_Badge>}
                {!waiting && last?.kind === "APEX_REPLY" && <AP_Badge tone="green">Apex replied</AP_Badge>}
                <AP_Badge tone={TONE[r.stage] ?? "slate"}>{r.stage}</AP_Badge>
                <ChevronRight className="size-4 shrink-0 text-slate-400" />
              </button>
            </li>
          );
        })}
      </ul>
    </AP_Card>
  );
}

function RequestDetail({ r }: { r: PortalRequest }) {
  const progress = r.tasksTotal > 0 ? Math.round((r.tasksDone / r.tasksTotal) * 100) : 0;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <AP_Badge tone={TONE[r.stage] ?? "slate"}>{r.stage}</AP_Badge>
        <span>Raised {formatShortDate(r.createdAt)}</span>
        {r.dueDate && <span>· due {formatShortDate(r.dueDate)}</span>}
        {r.closedAt && <span>· finished {formatShortDate(r.closedAt)}</span>}
      </div>

      {r.description && <p className="text-sm whitespace-pre-wrap text-slate-700">{r.description}</p>}

      {r.tasksTotal > 0 && (
        <div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand-600" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {r.tasksDone} of {r.tasksTotal} pieces of work finished
          </p>
        </div>
      )}

      <div>
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Messages</h3>
        {r.followUps.length === 0 ? (
          <p className="text-sm text-slate-500">Nothing has been sent either way yet.</p>
        ) : (
          <ul className="space-y-2">
            {r.followUps.map((m, i) => {
              const mine = FROM_CLIENT.has(m.kind);
              return (
                <li key={i} className={mine ? "rounded-lg bg-brand-50/70 p-3" : "rounded-lg bg-slate-50 p-3"}>
                  <p className="text-xs font-semibold text-slate-600">
                    {MESSAGE_LABEL[m.kind]}
                    {!mine && m.author ? ` — ${m.author}` : ""} · {formatShortDate(m.createdAt)}
                  </p>
                  <AP_MessageBody body={m.body} className="mt-1" />
                  <AP_MessageFiles files={m.attachments} urlFor={(fileId) => ClientMessageFileUrl(m.id, fileId)} />
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {r.approval === "PENDING" ? (
        <p className="text-xs text-slate-500">Apex has this and will come back to you. You can write once it is accepted.</p>
      ) : (
        <FollowUpForm number={r.number} hasHistory={r.followUps.length > 0} />
      )}
    </div>
  );
}

function FollowUpForm({ number, hasHistory }: { number: number; hasHistory: boolean }) {
  const [text, setText] = useState("");
  const [reminder, setReminder] = useState(false);
  const [picked, setPicked] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sent, setSent] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const recipients = useQuery({ queryKey: ["client", "recipients", number], queryFn: () => GetFollowUpRecipients(number) });
  const send = useApiMutation((message: string) => SendFollowUp(number, message, reminder), {
    invalidate: [["client", "requests"]],
    // Attached after the message exists: there is nothing to hang a file off until then.
    onSuccess: async (res) => {
      if (picked.length) {
        setUploading(true);
        for (const file of picked) await UploadClientMessageFile(res.messageId, file).catch(() => {});
        setUploading(false);
      }
      setText("");
      setReminder(false);
      setPicked([]);
      setSent(true);
    },
  });

  const line = (list: { name: string; email: string }[]) =>
    list.length === 0 ? "Nobody" : list.map((p) => (p.name ? `${p.name} <${p.email}>` : p.email)).join(", ");

  return (
    <form
      className="border-t border-slate-100 pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (hasWords(text)) send.mutate(text);
      }}
    >
      <h3 className="mb-2 text-sm font-semibold text-slate-900">{hasHistory ? "Reply" : "Ask about this"}</h3>
      {recipients.data && (
        <div className="mb-3 space-y-1 rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs">
          {([["From", [recipients.data.from]], ["To", recipients.data.to], ["Cc", recipients.data.cc], ["Bcc", recipients.data.bcc]] as const).map(
            ([label, list]) => (
              <div key={label} className="flex gap-2">
                <span className="w-10 shrink-0 font-semibold text-slate-500">{label}</span>
                <span className="min-w-0 break-words text-slate-700">{line([...list])}</span>
              </div>
            ),
          )}
        </div>
      )}
      {/* A letter, not a comment box: the greeting and the sign-off are fixed and the
          middle is theirs to write, so every message that leaves reads the same way. */}
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <p className="mb-2 text-sm text-slate-700">Dear Sirs,</p>
        <AP_RichText
          value={text}
          onChange={(html) => {
            setText(html);
            setSent(false);
          }}
          rows={3}
          placeholder="Write your message here…"
          ariaLabel="Your message"
        />
        <p className="mt-2 text-sm text-slate-700">Best Regards,</p>
      </div>
      {hasHistory && (
        <div className="mt-2">
          <AP_Checkbox label="I am chasing this — mark it as a reminder" checked={reminder} onChange={(e) => setReminder(e.target.checked)} />
        </div>
      )}
      {picked.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {picked.map((f, i) => (
            <li key={`${f.name}-${i}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700">
              <Paperclip className="size-3.5 text-slate-400" />
              <span className="max-w-48 truncate">{f.name}</span>
              <button type="button" onClick={() => setPicked(picked.filter((_, n) => n !== i))} aria-label={`Remove ${f.name}`}>
                <X className="size-3.5 text-slate-400 hover:text-red-600" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex items-center gap-3">
        <AP_Button type="submit" size="sm" disabled={send.isPending || uploading || !hasWords(text)}>
          <Send className="size-3.5" /> {uploading ? "Attaching…" : send.isPending ? "Sending…" : "Send"}
        </AP_Button>
        <input
          ref={picker}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            setPicked([...picked, ...Array.from(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        <AP_Button type="button" size="sm" variant="secondary" onClick={() => picker.current?.click()}>
          <Paperclip className="size-3.5" /> Attach a file
        </AP_Button>
        {sent && <span className="text-xs font-medium text-emerald-700">Sent — Apex has it.</span>}
      </div>
    </form>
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
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setRaised(null);
        }}
        className="flex w-full items-center gap-2 px-5 py-3.5 text-sm font-semibold text-brand-700"
      >
        <Plus className="size-4" /> New request
      </button>
      {raised !== null && !open && (
        <p className="border-t border-slate-100 px-5 py-3 text-sm text-emerald-700">
          Sent — it is #{raised}. It appears below as <strong>Awaiting review</strong> until Apex accepts it.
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
