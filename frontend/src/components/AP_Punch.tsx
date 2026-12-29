import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock, LogIn, LogOut, TriangleAlert } from "lucide-react";
import { CheckIn, CheckOut, CorrectShift, GetMyShifts } from "@/Shared/SharedService";
import { formatDuration } from "@/Shared/format";
import { useApiMutation } from "@/hooks/useApiMutation";
import { AP_Button } from "./AP_Button";

const KEY = ["shifts", "me"] as const;

/** Time of day, in the reader's own clock — the one they are looking at. */
const clock = (d: string | Date) => new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** Weekday of a plain YYYY-MM-DD. Read as UTC so the date is not shifted into its neighbour. */
const dayName = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });

/** Weekday of an instant, in the reader's own clock. */
const dayOf = (d: string) => new Date(d).toLocaleDateString("en-GB", { weekday: "short" });

const hm = (mins: number) => (mins <= 0 ? "0 min" : formatDuration(mins));

/**
 * Punching in and out, in the top bar.
 *
 * The clock is the server's; this says what it reads and sends the two instructions.
 * Closing the tab, sleeping the laptop or losing the connection therefore costs nobody
 * their hours — which is the point, because most of the work does not happen on this
 * website, and a shift that ended when the site closed would pay a developer nothing for
 * an afternoon spent in their editor.
 *
 * Only the open shift's own elapsed time ticks locally. The day and week totals are left
 * exactly as the server gave them, a minute old at worst, rather than added to and so
 * counting the running shift twice.
 */
export function AP_Punch() {
  const { data } = useQuery({ queryKey: KEY, queryFn: () => GetMyShifts(), refetchInterval: 60_000 });
  const [panel, setPanel] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const openedAt = data?.open?.startedAt;
  // Ticks only while something is running: a timer behind a stopped clock is a wasted render.
  useEffect(() => {
    if (!openedAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [openedAt]);

  const invalidate = [[...KEY], ["workload"]];
  const punchIn = useApiMutation(CheckIn, { invalidate });
  const punchOut = useApiMutation(CheckOut, { invalidate });
  const correct = useApiMutation(({ id, endedAt }: { id: string; endedAt: string }) => CorrectShift(id, endedAt), { invalidate });
  const busy = punchIn.isPending || punchOut.isPending;

  if (!data) return null;

  const running = openedAt ? Math.max(0, Math.round((now - new Date(openedAt).getTime()) / 60000)) : 0;
  const guessed = data.guessed;

  return (
    <div className="relative flex items-center gap-2">
      {openedAt ? (
        <>
          <button
            type="button"
            onClick={() => setPanel((o) => !o)}
            className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-100"
            aria-label={`Checked in since ${clock(openedAt)}. Hours this week: ${hm(data.weekMinutes)}`}
          >
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-2 animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
            </span>
            <span className="font-semibold tabular-nums text-slate-800">{hm(running)}</span>
            <span className="hidden text-xs text-slate-500 sm:inline">since {clock(openedAt)}</span>
          </button>
          <AP_Button size="sm" variant="secondary" disabled={busy} onClick={() => punchOut.mutate(undefined)}>
            <LogOut className="size-3.5" /> {punchOut.isPending ? "Checking out…" : "Check out"}
          </AP_Button>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => setPanel((o) => !o)}
            className="hidden items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-100 md:flex"
            aria-label={`Hours this week: ${hm(data.weekMinutes)}`}
          >
            <Clock className="size-4 text-slate-400" />
            <span className="tabular-nums">{hm(data.weekMinutes)} this week</span>
          </button>
          <AP_Button size="sm" disabled={busy} onClick={() => punchIn.mutate(undefined)}>
            <LogIn className="size-3.5" /> {punchIn.isPending ? "Checking in…" : "Check in"}
          </AP_Button>
        </>
      )}

      {panel && (
        <div className="absolute top-full right-0 z-30 mt-1 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
          <div className="flex items-baseline justify-between border-b border-slate-100 pb-2">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">This week</span>
            <span className="text-sm font-semibold tabular-nums text-slate-800">{hm(data.weekMinutes)}</span>
          </div>
          <ul className="mt-2 space-y-1">
            {data.days.map((d) => (
              <li key={d.date} className="flex items-center justify-between text-sm">
                <span className={d.today ? "font-semibold text-slate-800" : "text-slate-600"}>{dayName(d.date)}</span>
                <span className={`tabular-nums ${d.minutes ? "text-slate-700" : "text-slate-300"}`}>{hm(d.minutes)}</span>
              </li>
            ))}
          </ul>

          {/* The one number here nobody entered, so it is said out loud rather than filed
              quietly — and it can be put right from where it is admitted. */}
          {guessed?.endedAt && (
            <div className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900 ring-1 ring-amber-200">
              <p className="flex gap-1.5">
                <TriangleAlert className="mt-px size-3.5 shrink-0" />
                <span>
                  A shift from {dayOf(guessed.startedAt)} was left running, so it was closed for you at{" "}
                  <strong>{clock(guessed.endedAt)}</strong>.
                </span>
              </p>
              <label className="mt-2 flex items-center gap-2">
                <span className="shrink-0">It really ended at</span>
                <input
                  type="time"
                  defaultValue={clock(guessed.endedAt)}
                  disabled={correct.isPending}
                  className="rounded border border-amber-300 bg-white px-1.5 py-1"
                  // On blur rather than on change: a time field reports the hour before
                  // the minute is typed, and each report would be a saved correction.
                  onBlur={(e) => {
                    const [h, m] = e.target.value.split(":").map(Number);
                    if (!Number.isFinite(h) || !Number.isFinite(m)) return;
                    const when = new Date(guessed.endedAt as string);
                    when.setHours(h, m, 0, 0);
                    if (when.toISOString() !== guessed.endedAt) correct.mutate({ id: guessed.id, endedAt: when.toISOString() });
                  }}
                />
              </label>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
