import { Paperclip } from "lucide-react";
import { formatBytes } from "./AP_Attachments";

/**
 * The files that came with one message, as links.
 *
 * `urlFor` is passed in rather than built here: staff reach a message's files directly
 * and a client reaches the same files through their portal, and the component has no
 * business knowing which of those it is rendering for.
 */
export function AP_MessageFiles({
  files,
  urlFor,
}: {
  files: { id: string; filename: string; size: number }[];
  urlFor: (fileId: string) => string;
}) {
  if (files.length === 0) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {files.map((f) => (
        <li key={f.id}>
          <a
            href={urlFor(f.id)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:border-brand-300 hover:text-brand-700"
          >
            <Paperclip className="size-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{f.filename}</span>
            <span className="shrink-0 text-slate-400">{formatBytes(f.size)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
