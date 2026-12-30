import { useState } from "react";
import { Search } from "lucide-react";
import { AP_Avatar } from "./AP_Avatar";

type Person = { id: string; name: string; title?: string; avatarUrl?: string | null };

/**
 * Who should do this — one person, several, or nobody.
 *
 * Tick boxes rather than a multi-select, because a native one needs ctrl-click to pick a
 * second person and silently drops the first when somebody doesn't know that. Every
 * chosen person is also posted as a hidden field, so the form submits a list under one
 * name without this having to hold the form's state.
 *
 * The search box appears only once the list is long enough to need it: on a team of six
 * it would be one more thing to tab past.
 */
export function AP_PeoplePicker({
  name,
  people,
  value,
  onChange,
  disabled,
}: {
  /** Field name on the form. Each pick is posted under it. */
  name: string;
  people: Person[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const [find, setFind] = useState("");
  const needle = find.trim().toLowerCase();
  const shown = needle
    ? people.filter((p) => `${p.name} ${p.title ?? ""}`.toLowerCase().includes(needle))
    : people;

  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  return (
    <div className={disabled ? "pointer-events-none opacity-50" : undefined}>
      {/* What the form actually submits. The boxes below only decide what is in here. */}
      {value.map((id) => (
        <input key={id} type="hidden" name={name} value={id} />
      ))}

      {people.length > 8 && (
        <label className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1">
          <Search className="size-3.5 shrink-0 text-slate-400" />
          <input
            type="search"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder="Find somebody"
            className="w-full bg-transparent text-xs outline-none"
            aria-label="Find somebody"
          />
        </label>
      )}

      <div className="flex max-h-44 flex-col gap-0.5 overflow-y-auto rounded-lg border border-slate-200 p-1">
        {shown.length === 0 && <p className="px-2 py-1.5 text-xs text-slate-500">Nobody matches that.</p>}
        {shown.map((p) => {
          const on = value.includes(p.id);
          return (
            <label
              key={p.id}
              className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-slate-50 ${on ? "bg-brand-50" : ""}`}
            >
              <input type="checkbox" checked={on} onChange={() => toggle(p.id)} className="size-3.5 shrink-0 accent-brand-700" />
              <AP_Avatar name={p.name} src={p.avatarUrl ?? null} size={20} />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              {p.title && <span className="hidden shrink-0 truncate text-xs text-slate-500 sm:block">{p.title}</span>}
            </label>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {value.length === 0
          ? "Nobody picked — it goes to the project's lead."
          : value.length === 1
            ? "1 person on this task."
            : `${value.length} people share it — one task, one status, and all of them told.`}
      </p>
    </div>
  );
}
