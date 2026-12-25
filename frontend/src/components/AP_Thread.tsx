import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Paperclip, Search } from "lucide-react";
import type { RequestFile, Thread, ThreadMessage } from "@/Shared/Types";
import { formatAge, formatDateTime } from "@/Shared/format";
import { formatBytes } from "./AP_Attachments";
import { AP_Button } from "./AP_Button";
import { AP_Input } from "./AP_Input";
import { AP_MessageBody } from "./AP_MessageBody";
import { AP_MessageKind, messageKindLabel } from "./AP_MessageKind";

const PAGE = 20;

/**
 * A request's correspondence, built for a thread that got long.
 *
 * Three decisions, all of them about two hundred messages rather than three:
 *
 *  - Newest first. The question a thread answers is "what has happened lately", and
 *    oldest-first answers it after everything else.
 *  - One line each until opened. Thirty expanded letters is a wall nobody reads; a
 *    label, a name, a date and the first line of what was said is enough to find the
 *    one you want.
 *  - Files listed apart from the messages. "The spreadsheet they sent in March" is a
 *    search through files, and scrolling a conversation to find it is the thing this
 *    is here to stop.
 */
export function AP_Thread({
  number,
  fetchThread,
  fetchFiles,
  fileUrl,
  emptyText,
  side,
}: {
  number: number;
  fetchThread: (number: number, skip: number, limit: number) => Promise<Thread>;
  fetchFiles: (number: number) => Promise<{ files: RequestFile[] }>;
  fileUrl: (messageId: string, fileId: string) => string;
  emptyText: string;
  /**
   * Which end of the conversation is reading. The same message is sent by one side and
   * received by the other, and a trail that says "sent" to both is no use for settling
   * who was waiting on whom.
   */
  side: "apex" | "client";
}) {
  const [tab, setTab] = useState<"messages" | "files">("messages");
  const [shown, setShown] = useState(PAGE);
  const thread = useQuery({
    queryKey: ["thread", number, shown],
    queryFn: () => fetchThread(number, 0, shown),
  });
  const files = useQuery({
    queryKey: ["thread-files", number],
    queryFn: () => fetchFiles(number),
    enabled: tab === "files",
  });

  const total = thread.data?.total ?? 0;
  const messages = thread.data?.messages ?? [];
  const fileCount = messages.reduce((n, m) => n + m.attachments.length, 0);

  return (
    <div>
      <div className="mb-3 flex items-center gap-1 border-b border-slate-200">
        <Tab active={tab === "messages"} onClick={() => setTab("messages")} label={`Messages${total ? ` (${total})` : ""}`} />
        <Tab active={tab === "files"} onClick={() => setTab("files")} label={`Files${fileCount ? ` (${fileCount}+)` : ""}`} />
      </div>

      {tab === "messages" ? (
        thread.isLoading ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : total === 0 ? (
          <p className="text-sm text-slate-500">{emptyText}</p>
        ) : (
          <>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {messages.map((m) => (
                <Row key={m.id} m={m} fileUrl={fileUrl} side={side} />
              ))}
            </ul>
            {total > messages.length && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                <AP_Button type="button" size="sm" variant="secondary" onClick={() => setShown(shown + PAGE)}>
                  Show older
                </AP_Button>
                <span className="text-xs text-slate-500">
                  Showing the {messages.length} most recent of {total}
                </span>
              </div>
            )}
          </>
        )
      ) : (
        <Files q={files} fileUrl={fileUrl} />
      )}
    </div>
  );
}

function Tab({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        active
          ? "-mb-px border-b-2 border-brand-600 px-3 py-2 text-sm font-semibold text-brand-700"
          : "-mb-px border-b-2 border-transparent px-3 py-2 text-sm font-medium text-slate-500 hover:text-slate-800"
      }
    >
      {label}
    </button>
  );
}

/** One message: a line you can scan, and the letter underneath when you want it. */
function Row({
  m,
  fileUrl,
  side,
}: {
  m: ThreadMessage;
  fileUrl: (messageId: string, fileId: string) => string;
  side: "apex" | "client";
}) {
  const [open, setOpen] = useState(false);
  // Whether this one left or arrived, from where the reader is standing.
  const fromApex = m.kind === "APEX_REPLY";
  const outgoing = side === "apex" ? fromApex : !fromApex;
  // The first words, with the greeting skipped — every letter starts "Dear Sirs," and a
  // list of them all saying that identifies nothing.
  const preview = m.body
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/^\s*Dear Sirs,\s*/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 110);

  return (
    <li>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-start gap-2 px-3 py-2.5 text-left hover:bg-slate-50">
        {open ? <ChevronDown className="mt-0.5 size-4 shrink-0 text-slate-400" /> : <ChevronRight className="mt-0.5 size-4 shrink-0 text-slate-400" />}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <AP_MessageKind kind={m.kind} />
            <span className="text-xs font-semibold text-slate-800">{m.author}</span>
            <span className="text-xs text-slate-400" title={formatDateTime(m.createdAt)}>
              {outgoing ? "Sent" : "Received"} {formatDateTime(m.createdAt)}
            </span>
            {m.attachments.length > 0 && (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <Paperclip className="size-3" />
                {m.attachments.length}
              </span>
            )}
          </span>
          {!open && <span className="mt-0.5 block truncate text-xs text-slate-500">{preview}</span>}
        </span>
      </button>
      {open && (
        <div className="border-t border-slate-100 bg-slate-50/50 px-3 py-3">
          {/* The audit line: who, which way, and exactly when. */}
          <p className="mb-2 text-[11px] text-slate-500">
            <span className="font-semibold">{outgoing ? "Sent" : "Received"}</span> {formatDateTime(m.createdAt)} · {formatAge(m.createdAt)} ·{" "}
            {outgoing ? "by" : "from"} {m.author}
          </p>
          <AP_MessageBody body={m.body} />
          {m.sentTo.length > 0 && (
            <p className="mt-2 text-[11px] text-slate-400">
              {["TO", "CC", "BCC"]
                .map((line) => {
                  const people = m.sentTo.filter((p) => p.line === line);
                  return people.length ? `${line[0]}${line.slice(1).toLowerCase()}: ${people.map((p) => p.name || p.email).join(", ")}` : null;
                })
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          {m.attachments.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {m.attachments.map((a) => (
                <li key={a.id}>
                  <a
                    href={fileUrl(m.id, a.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:border-brand-300 hover:text-brand-700"
                  >
                    <Paperclip className="size-3.5 text-slate-400" />
                    <span className="max-w-56 truncate">{a.filename}</span>
                    <span className="text-slate-400">{formatBytes(a.size)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

/** Every file on the request, searchable, because that is how people look for one. */
function Files({
  q,
  fileUrl,
}: {
  q: { isLoading: boolean; data?: { files: RequestFile[] } };
  fileUrl: (messageId: string, fileId: string) => string;
}) {
  const [term, setTerm] = useState("");
  if (q.isLoading) return <p className="text-sm text-slate-400">Loading…</p>;
  const all = q.data?.files ?? [];
  if (all.length === 0) return <p className="text-sm text-slate-500">Nothing has been attached to this request yet.</p>;
  const needle = term.trim().toLowerCase();
  const shown = needle ? all.filter((f) => f.filename.toLowerCase().includes(needle)) : all;

  return (
    <div>
      {all.length > 8 && (
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
          <AP_Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Find a file by name" className="py-1.5 pl-8" aria-label="Find a file" />
        </div>
      )}
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {shown.map((f) => (
          <li key={f.id} className="flex items-center gap-3 px-3 py-2">
            <Paperclip className="size-4 shrink-0 text-slate-400" />
            <a href={fileUrl(f.messageId, f.id)} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm text-brand-700 hover:underline">
              {f.filename}
            </a>
            <span className="hidden shrink-0 text-xs text-slate-500 sm:block">{messageKindLabel(f.kind)}</span>
            <span className="hidden shrink-0 text-xs text-slate-400 md:block">{f.author}</span>
            <span className="hidden shrink-0 text-xs text-slate-400 lg:block">{formatDateTime(f.at)}</span>
            <span className="shrink-0 text-xs text-slate-400">{formatBytes(f.size)}</span>
          </li>
        ))}
      </ul>
      {needle && shown.length === 0 && <p className="mt-2 text-sm text-slate-500">No file matches “{term}”.</p>}
    </div>
  );
}
