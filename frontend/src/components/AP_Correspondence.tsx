import { useRef, useState } from "react";
import { Paperclip, Send, X } from "lucide-react";
import { GetRequestFiles, GetThread, MessageFileUrl, ReplyToClient, UploadMessageFile } from "@/Shared/SharedService";
import type { RequestComment } from "@/Shared/Types";
import { useApiMutation } from "@/hooks/useApiMutation";
import { TASK_KEYS } from "@/hooks/useTasks";
import { AP_Button } from "./AP_Button";
import { AP_Card } from "./AP_Card";
import { AP_CardHeader } from "./AP_CardHeader";
import { AP_RichText } from "./AP_RichText";
import { AP_Thread } from "./AP_Thread";

const OUTSIDE = new Set(["CLIENT_EMAIL", "CLIENT_REPLY", "CLIENT_REMINDER", "APEX_REPLY"]);

/** Whether anything was actually written, once the markup is taken away. */
const hasWords = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim().length > 0;


/**
 * Everything said to and by the client on this request, in order.
 *
 * Kept on the request rather than in somebody's mailbox: "has the client been answered?"
 * was otherwise a question only the person who answered could settle, and only from
 * memory. Anyone who can open the request can see it, which includes everybody holding
 * a task on it.
 */
export function AP_Correspondence({ number, client, messages }: { number: number; client: string; messages: RequestComment[] }) {
  const thread = messages.filter((m) => OUTSIDE.has(m.kind));
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sent, setSent] = useState<number | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const reply = useApiMutation((message: string) => ReplyToClient(number, message), {
    invalidate: [...TASK_KEYS, ["thread"], ["thread-files"]],
    // The files go up after the message exists, because there is nothing to hang them
    // off until it does — the same order the new-request screen uses.
    onSuccess: async (res) => {
      if (files.length) {
        setUploading(true);
        for (const file of files) await UploadMessageFile(res.messageId, file).catch(() => {});
        setUploading(false);
      }
      setText("");
      setFiles([]);
      setSent(res.sentTo);
    },
  });

  const waiting = thread.length > 0 && thread[thread.length - 1]!.kind !== "APEX_REPLY";

  return (
    <AP_Card className="mb-4">
      <AP_CardHeader
        title={`Correspondence with ${client}`}
        description={
          thread.length === 0
            ? "Nothing has been sent either way yet."
            : waiting
              ? "The client is waiting on a reply."
              : "The client has been answered."
        }
      />
      <div className="px-5 pb-4">
        <AP_Thread
          number={number}
          fetchThread={GetThread}
          fetchFiles={GetRequestFiles}
          fileUrl={MessageFileUrl}
          emptyText="Nothing has been sent either way yet."
          side="apex"
        />
      </div>
      <form
        className="border-t border-slate-100 px-5 py-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (hasWords(text)) reply.mutate(text);
        }}
      >
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <p className="mb-2 text-sm text-slate-700">Dear Sirs,</p>
          <AP_RichText
            value={text}
            onChange={(html) => {
              setText(html);
              setSent(null);
            }}
            rows={3}
            placeholder={`Reply to ${client}…`}
            ariaLabel="Reply to the client"
          />
          <p className="mt-2 text-sm text-slate-700">Best Regards,</p>
        </div>
        {files.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700">
                <Paperclip className="size-3.5 text-slate-400" />
                <span className="max-w-48 truncate">{f.name}</span>
                <button type="button" onClick={() => setFiles(files.filter((_, n) => n !== i))} aria-label={`Remove ${f.name}`}>
                  <X className="size-3.5 text-slate-400 hover:text-red-600" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          <AP_Button type="submit" size="sm" disabled={reply.isPending || uploading || !hasWords(text)}>
            <Send className="size-3.5" /> {uploading ? "Attaching…" : reply.isPending ? "Sending…" : "Send to client"}
          </AP_Button>
          <input
            ref={picker}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              setFiles([...files, ...Array.from(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
          <AP_Button type="button" size="sm" variant="secondary" onClick={() => picker.current?.click()}>
            <Paperclip className="size-3.5" /> Attach
          </AP_Button>
          {sent !== null && <span className="text-xs font-medium text-emerald-700">Sent to {sent} recipient(s), and kept on this request.</span>}
          <span className="ml-auto text-[11px] text-slate-400">Goes to the client's portal contacts and the copies set in Settings.</span>
        </div>
      </form>
    </AP_Card>
  );
}
