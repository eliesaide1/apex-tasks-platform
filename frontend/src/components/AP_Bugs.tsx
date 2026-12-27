import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bug as BugIcon, ChevronDown, ChevronRight, Plus, Search, Trash } from "lucide-react";
import { BugFileUrl, CreateBug, DeleteBug, GetBugs, UpdateBug, UploadBugFile } from "@/Shared/SharedService";
import {
  BUG_ENVIRONMENTS,
  BUG_ENVIRONMENT_LABELS,
  BUG_SEVERITIES,
  BUG_SEVERITY_LABELS,
  BUG_STATUSES,
  BUG_STATUS_LABELS,
  BUG_TYPES,
  BUG_TYPE_LABELS,
  type BugEnvironment,
  type BugSeverity,
  type BugStatus,
  type BugType,
} from "@/Shared/constants";
import { formatShortDate } from "@/Shared/format";
import { formValues, confirmAction } from "@/Shared/SharedFunctions";
import type { Bug } from "@/Shared/Types";
import { useApiMutation } from "@/hooks/useApiMutation";
import { useLookups } from "@/hooks/useLookups";
import { AP_Badge } from "./AP_Badge";
import { AP_Button } from "./AP_Button";
import { AP_Card } from "./AP_Card";
import { AP_CardHeader } from "./AP_CardHeader";
import { AP_Field } from "./AP_Field";
import { AP_FilePicker } from "./AP_FilePicker";
import { AP_MessageFiles } from "./AP_MessageFiles";
import { AP_Input } from "./AP_Input";
import { AP_Select } from "./AP_Select";
import { AP_Textarea } from "./AP_Textarea";

const SEVERITY_TONE: Record<string, "slate" | "blue" | "amber" | "red"> = {
  LOW: "slate",
  MEDIUM: "blue",
  HIGH: "amber",
  CRITICAL: "red",
};
const STATUS_TONE: Record<string, "slate" | "blue" | "amber" | "green" | "red"> = {
  OPEN: "red",
  IN_PROGRESS: "amber",
  SOLVED: "blue",
  RETESTING: "amber",
  CLOSED: "green",
  REJECTED: "slate",
};

const key = (number: number) => ["bugs", number] as const;

/**
 * What the thing actually did, kept beside what somebody asked for.
 *
 * A bug is not a task: it is found rather than planned, described in the words of what
 * was seen, and answered in the words of what was changed — by two different people, at
 * two different times. Filing it as a task loses both halves of that, which is why teams
 * that only have tasks end up keeping bugs in a spreadsheet.
 *
 * Raising and editing are open to anyone who can see the request. The person who finds a
 * bug is the person testing, and a register only an admin can write in is a register
 * nobody writes in.
 */
/** What this team calls them, in the two forms the screen needs. */
const words = (label: "BUG" | "CORRECTION") =>
  label === "CORRECTION"
    ? { one: "correction", many: "Corrections", add: "Add a correction", none: "Nothing has been raised against this request." }
    : { one: "bug", many: "Bugs", add: "Report a bug", none: "Nothing has been reported against this request." };

export function AP_Bugs({
  number,
  label = "BUG",
  tasks = [],
}: {
  number: number;
  label?: "BUG" | "CORRECTION";
  /** The request's tasks, so a finding can say which one it is about. */
  tasks?: { id: string; title: string }[];
}) {
  const word = words(label);
  const [filters, setFilters] = useState<{ status: string; q: string }>({ status: "", q: "" });
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const query = useQuery({
    queryKey: [...key(number), filters],
    queryFn: () => GetBugs(number, { ...(filters.status ? { status: filters.status } : {}), ...(filters.q ? { q: filters.q } : {}) }),
  });
  const create = useApiMutation((body: Record<string, unknown>) => CreateBug(number, body), {
    invalidate: [[...key(number)]],
    // Uploaded after the bug exists: a screenshot needs something to hang off.
    onSuccess: async (res) => {
      if (picked.length) {
        setUploading(true);
        for (const file of picked) await UploadBugFile(res.id, file).catch(() => {});
        setUploading(false);
      }
      setPicked([]);
      setAdding(false);
    },
  });

  const bugs = query.data?.bugs ?? [];
  const open = query.data?.open ?? 0;

  function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    create.mutate(formValues(form), { onSuccess: () => form.reset() });
  }

  return (
    <AP_Card className="mb-4">
      <AP_CardHeader
        title={`${word.many}${bugs.length ? ` (${bugs.length})` : ""}`}
        description={open > 0 ? `${open} still open.` : bugs.length ? "All of them are closed." : word.none}
      />

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
          <AP_Input
            value={filters.q}
            onChange={(e) => setFilters({ ...filters, q: e.target.value })}
            placeholder="Find in what was seen or done"
            className="w-full py-1.5 pl-8 sm:w-64"
            aria-label="Search the bugs"
          />
        </div>
        <AP_Select
          value={filters.status}
          onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          className="w-auto py-1.5"
          aria-label="Filter by status"
        >
          <option value="">Any status</option>
          {BUG_STATUSES.map((s) => (
            <option key={s} value={s}>
              {BUG_STATUS_LABELS[s as BugStatus]}
            </option>
          ))}
        </AP_Select>
        <AP_Button type="button" size="sm" variant="secondary" className="ml-auto" onClick={() => setAdding((v) => !v)}>
          <Plus className="size-3.5" /> {word.add}
        </AP_Button>
      </div>

      {adding && (
        <form onSubmit={onCreate} className="border-b border-slate-100 bg-slate-50/60 px-5 py-4">
          <Fields tasks={tasks} label={label} />
          <div className="mt-3">
            <AP_FilePicker files={picked} onChange={setPicked} label="Attach a screenshot" />
          </div>
          <div className="mt-3 flex gap-2">
            <AP_Button type="submit" size="sm" disabled={create.isPending || uploading}>
              {uploading ? "Attaching…" : create.isPending ? "Saving…" : label === "CORRECTION" ? "Add it" : "Report it"}
            </AP_Button>
            <AP_Button type="button" size="sm" variant="secondary" onClick={() => setAdding(false)}>
              Cancel
            </AP_Button>
          </div>
        </form>
      )}

      {query.isLoading ? (
        <p className="px-5 py-4 text-sm text-slate-400">Loading…</p>
      ) : bugs.length === 0 ? (
        <p className="px-5 py-4 text-sm text-slate-500">
          {filters.q || filters.status ? `No ${word.one} matches that.` : "Nothing raised yet."}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {bugs.map((b) => (
            <Row key={b.id} b={b} number={number} label={label} tasks={tasks} />
          ))}
        </ul>
      )}
    </AP_Card>
  );
}

/** One bug: a line that says enough to triage, opening to the whole record. */
function Row({
  b,
  number,
  label,
  tasks,
}: {
  b: Bug;
  number: number;
  label: "BUG" | "CORRECTION";
  tasks: { id: string; title: string }[];
}) {
  const word = words(label);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const update = useApiMutation((body: Record<string, unknown>) => UpdateBug(b.id, body), {
    invalidate: [[...key(number)]],
    onSuccess: async () => {
      if (picked.length) {
        setUploading(true);
        for (const file of picked) await UploadBugFile(b.id, file).catch(() => {});
        setUploading(false);
        setPicked([]);
      }
      setOpen(false);
    },
  });
  const del = useApiMutation(() => DeleteBug(b.id), { invalidate: [[...key(number)]] });

  return (
    <li>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-start gap-2 px-5 py-2.5 text-left hover:bg-slate-50">
        {open ? <ChevronDown className="mt-0.5 size-4 shrink-0 text-slate-400" /> : <ChevronRight className="mt-0.5 size-4 shrink-0 text-slate-400" />}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500">
              <BugIcon className="size-3.5" /> {b.number}
            </span>
            <AP_Badge tone={STATUS_TONE[b.status] ?? "slate"}>{BUG_STATUS_LABELS[b.status as BugStatus] ?? b.status}</AP_Badge>
            <AP_Badge tone={SEVERITY_TONE[b.severity] ?? "slate"}>{BUG_SEVERITY_LABELS[b.severity as BugSeverity] ?? b.severity}</AP_Badge>
            <span className="text-xs text-slate-500">{BUG_TYPE_LABELS[b.type as BugType] ?? b.type}</span>
            {b.devUser && <span className="text-xs text-slate-500">· {b.devUser.name}</span>}
            <span className="text-xs text-slate-400">· {formatShortDate(b.createdAt)}</span>
            {b.attachments.length > 0 && <span className="text-xs text-slate-500">· {b.attachments.length} file{b.attachments.length === 1 ? "" : "s"}</span>}
          </span>
          {!open && <span className="mt-0.5 block truncate text-xs text-slate-600">{b.testDetails}</span>}
        </span>
      </button>
      {open && (
        <div className="border-t border-slate-100 bg-slate-50/50 px-5 py-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              update.mutate(formValues(e.currentTarget));
            }}
          >
            <Fields bug={b} tasks={tasks} label={label} />
            <div className="mt-3">
              <AP_MessageFiles files={b.attachments} urlFor={(fileId) => BugFileUrl(b.id, fileId)} />
            </div>
            <div className="mt-3">
              <AP_FilePicker files={picked} onChange={setPicked} label="Attach a screenshot" />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2">
              <AP_Button type="submit" size="sm" disabled={update.isPending || uploading}>
                {uploading ? "Attaching…" : update.isPending ? "Saving…" : "Save"}
              </AP_Button>
              <span className="text-xs text-slate-400">
                Reported by {b.createdBy?.name ?? "someone"} on {formatShortDate(b.createdAt)}
                {b.solvedAt && ` · solved ${formatShortDate(b.solvedAt)}`}
                {b.closedAt && ` · closed ${formatShortDate(b.closedAt)}`}
              </span>
              <button
                type="button"
                onClick={() =>
                  confirmAction({
                    title: `Delete ${word.one} ${b.number}?`,
                    message: "What was raised and what was done about it go with it.",
                    onConfirm: () => del.mutate(undefined),
                  })
                }
                className="ml-auto rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                aria-label={`Delete ${word.one} ${b.number}`}
              >
                <Trash className="size-4" />
              </button>
            </div>
          </form>
        </div>
      )}
    </li>
  );
}

/** The record itself. The same fields whether it is being raised or answered. */
function Fields({ bug, tasks, label }: { bug?: Bug; tasks: { id: string; title: string }[]; label: "BUG" | "CORRECTION" }) {
  const { users } = useLookups();
  return (
    <div className="grid gap-3 sm:grid-cols-6">
      {/* Naming a task puts it back on somebody's list: delivery marked everything done,
          and what was delivered wrong is not. */}
      {tasks.length > 0 && (
        <AP_Field label="Which task is this about?" hint="Naming one sends it back to To do." className="sm:col-span-6">
          <AP_Select name="task" defaultValue={bug?.task ?? ""}>
            <option value="">— The request as a whole</option>
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </AP_Select>
        </AP_Field>
      )}
      <AP_Field label={label === "CORRECTION" ? "What is wrong, and what it should be" : "What was done, and what happened"} className="sm:col-span-6">
        <AP_Textarea name="testDetails" rows={3} required maxLength={5000} defaultValue={bug?.testDetails ?? ""} placeholder="The steps, and what the product did instead." />
      </AP_Field>

      <AP_Field label="Type" className="sm:col-span-2">
        <AP_Select name="type" defaultValue={bug?.type ?? "ERROR"}>
          {BUG_TYPES.map((t) => (
            <option key={t} value={t}>
              {BUG_TYPE_LABELS[t]}
            </option>
          ))}
        </AP_Select>
      </AP_Field>
      <AP_Field label="Severity" className="sm:col-span-2">
        <AP_Select name="severity" defaultValue={bug?.severity ?? "MEDIUM"}>
          {BUG_SEVERITIES.map((s) => (
            <option key={s} value={s}>
              {BUG_SEVERITY_LABELS[s]}
            </option>
          ))}
        </AP_Select>
      </AP_Field>
      <AP_Field label="Status" className="sm:col-span-2">
        <AP_Select name="status" defaultValue={bug?.status ?? "OPEN"}>
          {BUG_STATUSES.map((s) => (
            <option key={s} value={s}>
              {BUG_STATUS_LABELS[s]}
            </option>
          ))}
        </AP_Select>
      </AP_Field>

      <AP_Field label="Found on" className="sm:col-span-2">
        <AP_Select name="environment" defaultValue={bug?.environment ?? "QA"}>
          {BUG_ENVIRONMENTS.map((e) => (
            <option key={e} value={e}>
              {BUG_ENVIRONMENT_LABELS[e as BugEnvironment]}
            </option>
          ))}
        </AP_Select>
      </AP_Field>
      <AP_Field label="Database" className="sm:col-span-2">
        <AP_Select name="dbEnvironment" defaultValue={bug?.dbEnvironment ?? "QA"}>
          {BUG_ENVIRONMENTS.map((e) => (
            <option key={e} value={e}>
              {BUG_ENVIRONMENT_LABELS[e as BugEnvironment]}
            </option>
          ))}
        </AP_Select>
      </AP_Field>
      <AP_Field label="Release" className="sm:col-span-2">
        <AP_Input name="release" maxLength={120} defaultValue={bug?.release ?? ""} placeholder="e.g. 1.4.2" />
      </AP_Field>

      <AP_Field label="Where in the product" className="sm:col-span-3">
        <AP_Input name="bugPath" maxLength={200} defaultValue={bug?.bugPath ?? ""} placeholder="e.g. Checkout → payment step" />
      </AP_Field>
      <AP_Field label="Where in the code" className="sm:col-span-3" hint="Filled in by whoever traced it.">
        <AP_Input name="programPath" maxLength={200} defaultValue={bug?.programPath ?? ""} />
      </AP_Field>

      <AP_Field label="With" className="sm:col-span-2" hint="Who is fixing it.">
        <AP_Select name="devUser" defaultValue={bug?.devUser?.id ?? ""}>
          <option value="">— Nobody yet</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </AP_Select>
      </AP_Field>
      <AP_Field label="What was changed" className="sm:col-span-4">
        <AP_Textarea name="devDetails" rows={2} maxLength={5000} defaultValue={bug?.devDetails ?? ""} placeholder="Written by whoever fixed it." />
      </AP_Field>
      <AP_Field label="What was checked afterwards" className="sm:col-span-6">
        <AP_Textarea name="retestDetails" rows={2} maxLength={5000} defaultValue={bug?.retestDetails ?? ""} placeholder="Re-testing: what was tried, and whether it held." />
      </AP_Field>
    </div>
  );
}
