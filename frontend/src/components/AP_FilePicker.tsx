import { useRef } from "react";
import { Paperclip, X } from "lucide-react";
import { AP_Button } from "./AP_Button";

/**
 * Files chosen before there is anything to attach them to.
 *
 * Everything here is created first and uploaded to afterwards — a message, a bug, a
 * request — because a file needs an owner with an id. So the picker holds them in the
 * form until the thing exists, which is the same shape in three places and written once.
 */
export function AP_FilePicker({
  files,
  onChange,
  label = "Attach",
}: {
  files: File[];
  onChange: (files: File[]) => void;
  label?: string;
}) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      {files.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700">
              <Paperclip className="size-3.5 text-slate-400" />
              <span className="max-w-48 truncate">{f.name}</span>
              <button type="button" onClick={() => onChange(files.filter((_, n) => n !== i))} aria-label={`Remove ${f.name}`}>
                <X className="size-3.5 text-slate-400 hover:text-red-600" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={picker}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          onChange([...files, ...Array.from(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      <AP_Button type="button" size="sm" variant="secondary" onClick={() => picker.current?.click()}>
        <Paperclip className="size-3.5" /> {label}
      </AP_Button>
    </>
  );
}
