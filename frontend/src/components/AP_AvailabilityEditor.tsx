import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { DAYS, WEEK_ORDER } from "@/Shared/constants";
import { scheduleKey } from "@/hooks/useSchedule";
import { SaveAvailability } from "@/Shared/SharedService";
import { useApiMutation } from "@/hooks/useApiMutation";
import { AP_Button } from "@/components/AP_Button";
import { AP_Checkbox } from "@/components/AP_Checkbox";
import { AP_Input } from "@/components/AP_Input";
import { AP_Select } from "@/components/AP_Select";

type Row = { key: number; dayOfWeek: number; kind: string; start: string; end: string; note: string };
type DayMode = "windows" | "OFF" | "UNSPECIFIED" | "none";

let nextKey = 1;

/**
 * One row standing for both kinds of window at once.
 *
 * Most people's answer to "when do you work" and "when can you be reached" is the same
 * sentence, and saying it twice is both tedious and a chance to let the two drift. It is
 * only ever a row on this screen: what is stored is still two windows, because they are
 * two different claims and every other screen reads them as such.
 */
const BOTH = "BOTH";

/** Two windows that say the same thing about the same hours are one row saying "both". */
function pairUp(list: { dayOfWeek: number; kind: string; start: string; end: string; note: string }[]) {
  const out: typeof list = [];
  const taken = new Set<number>();
  list.forEach((w, i) => {
    if (taken.has(i)) return;
    if (w.kind === "WORK" || w.kind === "AVAILABLE") {
      const other = w.kind === "WORK" ? "AVAILABLE" : "WORK";
      const j = list.findIndex(
        (x, n) => n !== i && !taken.has(n) && x.kind === other && x.dayOfWeek === w.dayOfWeek && x.start === w.start && x.end === w.end,
      );
      if (j !== -1) {
        taken.add(i);
        taken.add(j);
        // The note of whichever carries one, so writing it on either survives the pairing.
        out.push({ ...w, kind: BOTH, note: w.note || list[j]!.note });
        return;
      }
    }
    taken.add(i);
    out.push(w);
  });
  return out;
}

export function AP_AvailabilityEditor({
  userId,
  initial,
}: {
  userId: string;
  initial: { dayOfWeek: number; kind: string; start: string; end: string; note: string }[];
}) {
  const [rows, setRows] = useState<Row[]>(() => pairUp(initial).map((r) => ({ ...r, key: nextKey++ })));
  const [dirty, setDirty] = useState(false);
  /**
   * One pattern for the whole week.
   *
   * Most people's week is the same seven times over, and typing it seven times is both
   * tedious and the reason a schedule ends up with Thursday quietly different from the
   * rest. While this is on, whatever is set on one day is what every day says — and
   * turning it off leaves the days exactly as they are, to be edited apart.
   */
  const [sameEveryDay, setSameEveryDay] = useState(false);
  const [saved, setSaved] = useState(false);
  const save = useApiMutation((windows: Omit<Row, "key">[]) => SaveAvailability(userId, windows), {
    invalidate: [scheduleKey],
    onSuccess: () => setSaved(true),
  });

  /** Copy one day's rows onto every day of the week, keeping each day's own keys. */
  const spread = (next: Row[], from: number) => {
    const pattern = next.filter((r) => r.dayOfWeek === from);
    return WEEK_ORDER.flatMap((day) =>
      day === from ? pattern : pattern.map((r) => ({ ...r, key: nextKey++, dayOfWeek: day })),
    );
  };

  const update = (next: Row[], touched?: number) => {
    setRows(sameEveryDay && touched !== undefined ? spread(next, touched) : next);
    setDirty(true);
    setSaved(false);
  };

  const applyToWholeWeek = (on: boolean) => {
    setSameEveryDay(on);
    if (!on) return;
    // The first day that has anything on it is the one the rest copy — Monday in the
    // common case, since that is where people start filling it in.
    const source = WEEK_ORDER.find((d) => rows.some((r) => r.dayOfWeek === d));
    if (source === undefined) return;
    setRows(spread(rows, source));
    setDirty(true);
    setSaved(false);
  };

  const modeOf = (day: number): DayMode => {
    const list = rows.filter((r) => r.dayOfWeek === day);
    if (!list.length) return "none";
    if (list.some((r) => r.kind === "OFF")) return "OFF";
    if (list.some((r) => r.kind === "UNSPECIFIED")) return "UNSPECIFIED";
    return "windows";
  };

  const setMode = (day: number, mode: DayMode) => {
    const others = rows.filter((r) => r.dayOfWeek !== day);
    if (mode === "none") return update(sameEveryDay ? [] : others, day);
    if (mode === "OFF" || mode === "UNSPECIFIED") {
      return update([...others, { key: nextKey++, dayOfWeek: day, kind: mode, start: "00:00", end: "00:00", note: "" }], day);
    }
    update([...others, { key: nextKey++, dayOfWeek: day, kind: "AVAILABLE", start: "18:00", end: "20:00", note: "" }], day);
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setDirty(false);
    // "Both" is split back into the two windows it stands for on the way out.
    const windows = rows.flatMap(({ dayOfWeek, kind, start, end, note }) =>
      kind === BOTH
        ? [
            { dayOfWeek, kind: "WORK", start, end, note },
            { dayOfWeek, kind: "AVAILABLE", start, end, note },
          ]
        : [{ dayOfWeek, kind, start, end, note }],
    );
    save.mutate(windows);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
        <AP_Checkbox
          label="Same hours every day (Monday to Sunday)"
          checked={sameEveryDay}
          onChange={(e) => applyToWholeWeek(e.target.checked)}
        />
        <p className="mt-1 ml-6 text-xs text-slate-500">
          {sameEveryDay
            ? "Every day follows whatever you set below. Untick to give a day its own hours."
            : "Fill in one day, tick this, and the rest of the week copies it."}
        </p>
      </div>

      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {WEEK_ORDER.map((day) => {
          const mode = modeOf(day);
          const windows = rows.filter((r) => r.dayOfWeek === day);
          return (
            <div key={day} className="flex flex-col gap-3 p-4 md:flex-row md:items-start">
              <div className="w-full shrink-0 md:w-40">
                <p className="text-sm font-semibold text-slate-800">{DAYS[day]}</p>
                <AP_Select
                  value={mode}
                  onChange={(e) => setMode(day, e.target.value as DayMode)}
                  className="mt-1.5 py-1.5 text-xs"
                  aria-label={`${DAYS[day]} status`}
                >
                  <option value="windows">Available at…</option>
                  <option value="UNSPECIFIED">Available, hours unspecified</option>
                  <option value="OFF">Off</option>
                  <option value="none">Not set</option>
                </AP_Select>
              </div>

              <div className="flex-1 space-y-2">
                {mode === "windows" &&
                  windows.map((w) => (
                    <div key={w.key} className="flex flex-wrap items-center gap-2">
                      <AP_Input
                        type="time"
                        value={w.start}
                        step={300}
                        onChange={(e) => update(rows.map((r) => (r.key === w.key ? { ...r, start: e.target.value } : r)), day)}
                        className="w-28 py-1.5"
                        aria-label="Start"
                      />
                      <span className="text-slate-400">–</span>
                      {/* The same clock as the start. It cannot offer 24:00, so an end of
                          00:00 is saved as midnight at the end of the day. */}
                      <AP_Input
                        type="time"
                        value={w.end}
                        step={300}
                        title="Pick an end time. 00:00 means midnight at the end of the day."
                        onChange={(e) => update(rows.map((r) => (r.key === w.key ? { ...r, end: e.target.value } : r)), day)}
                        className="w-28 py-1.5"
                        aria-label="End"
                      />
                      <AP_Select
                        value={w.kind}
                        onChange={(e) => update(rows.map((r) => (r.key === w.key ? { ...r, kind: e.target.value } : r)), day)}
                        className="w-auto py-1.5 text-xs"
                        aria-label="Type"
                      >
                        <option value="AVAILABLE">Contact window</option>
                        <option value="WORK">Work window</option>
                        <option value={BOTH}>Both</option>
                      </AP_Select>
                      <AP_Input
                        value={w.note}
                        placeholder="Note (optional)"
                        maxLength={200}
                        onChange={(e) => update(rows.map((r) => (r.key === w.key ? { ...r, note: e.target.value } : r)), day)}
                        className="w-full py-1.5 sm:min-w-40 sm:flex-1"
                        aria-label="Note"
                      />
                      <button
                        type="button"
                        onClick={() => update(rows.filter((r) => r.key !== w.key), day)}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        aria-label="Remove window"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  ))}
                {mode === "windows" && (
                  <button
                    type="button"
                    onClick={() => update([...rows, { key: nextKey++, dayOfWeek: day, kind: "AVAILABLE", start: "", end: "", note: "" }], day)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
                  >
                    <Plus className="size-3.5" /> Add window
                  </button>
                )}
                {(mode === "OFF" || mode === "UNSPECIFIED") && (
                  <AP_Input
                    value={windows[0]?.note ?? ""}
                    placeholder={mode === "OFF" ? "e.g. Day off" : "e.g. Usually afternoons, confirm by WhatsApp"}
                    maxLength={200}
                    onChange={(e) => update(rows.map((r) => (r.key === windows[0]?.key ? { ...r, note: e.target.value } : r)), day)}
                    className="max-w-md py-1.5"
                    aria-label="Note"
                  />
                )}
                {mode === "none" && <p className="pt-2 text-xs text-slate-400">No availability entered for this day.</p>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-3">
        <AP_Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save availability"}
        </AP_Button>
        {saved && !dirty && <span className="text-sm text-emerald-700">Saved.</span>}
        {dirty && <span className="text-xs text-amber-700">Unsaved changes</span>}
      </div>
    </form>
  );
}
