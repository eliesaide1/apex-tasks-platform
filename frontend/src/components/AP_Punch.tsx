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

/** The same figure with the words taken out, for a header that has run out of width. */
const compact = (mins: number) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `${h}h${String(m).padStart(2, "0")}` : `${m}m`;
};

/**
 * Punching in and out, in the top bar.
 *
 * This poll is also the heartbeat. While a shift is open the page asks the server for the
 * clock every half minute, and that same request is what says "still here" — so there is
 * no second timer and no extra traffic. Stop asking for longer than the grace window and
 * the server ends the shift at the last one, which is how closing the tab, shutting the
 * laptop or losing the connection all end up as a check out at the right time.
 *
 * `refetchIntervalInBackground` is what makes that true rather than nearly true. Without
 * it React Query stops polling the moment the window loses focus, and somebody who
 * switched to their editor with the site still open would be checked out three minutes
 * later for working.
 *
 * Only the open shift's own elapsed time ticks locally. The day and week totals are left
 * exactly as the server gave them rather than added to, which would count the running
 * shift twice.
 */
export function AP_Punch() {
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: () => GetMyShifts(),
    // Half the beat the server expects, so one dropped request is not a check out.
    refetchInterval: (query) => (query.state.data?.open ? 30_000 : 60_000),
    refetchIntervalInBackground: true,
  });
  const [panel, setPanel] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const openedAt = data?.open?.startedAt;
  // Ticks only while something is running: a timer behind a stopped clock is a wasted render.
  useEffect(() => {
    if (!openedAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [openedAt]);

  // Attendance too: an admin watching that page is often the person pressing this, and a
  // row that appears a minute later reads as a button that did not work.
  const invalidate = [[...KEY], ["workload"], ["attendance"]];
  const punchIn = useApiMutation(CheckIn, { invalidate });
  const punchOut = useApiMutation(CheckOut, { invalidate });
  const correct = useApiMutation(({ id, endedAt }: { id: string; endedAt: string }) => CorrectShift(id, endedAt), { invalidate });
  const busy = punchIn.isPending || punchOut.isPending;

  if (!data) return null;

  const running = openedAt ? Math.max(0, Math.round((now - new Date(openedAt).getTime()) / 60000)) : 0;
  const guessed = data.guessed;

  return (
    <div className="relative flex shrink-0 items-center gap-1.5 sm:gap-2">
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
            <span className="font-semibold tabular-nums text-slate-800">
              <span className="sm:hidden">{compact(running)}</span>
              <span className="hidden sm:inline">{hm(running)}</span>
            </span>
            <span className="hidden text-xs text-slate-500 sm:inline">since {clock(openedAt)}</span>
          </button>
          {/* On a phone the header has room for one control, and it is the clock itself;
              checking out moves into the panel a tap away.

              Hidden on a wrapper rather than on the button: AP_Button's own `inline-flex`
              is defined after `hidden` in the stylesheet, so `hidden` on the button itself
              loses and the button stays on screen. */}
          <span className="hidden sm:inline-flex">
            <AP_Button size="sm" variant="secondary" disabled={busy} onClick={() => punchOut.mutate(undefined)}>
              <LogOut className="size-3.5" /> {punchOut.isPending ? "Checking out…" : "Check out"}
            </AP_Button>
          </span>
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
        <div className="fixed inset-x-3 top-[4.25rem] z-30 rounded-xl border border-slate-200 bg-white p-3 shadow-lg sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-1 sm:w-76">
          {/* Said here as well as in the badge, because the badge drops it for want of
              width on a narrow screen. */}
          {openedAt && (
            <div className="sm:hidden">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500">Checked in at {clock(openedAt)}</span>
                <AP_Button size="sm" variant="secondary" disabled={busy} onClick={() => punchOut.mutate(undefined)}>
                  <LogOut className="size-3.5" /> {punchOut.isPending ? "Checking out…" : "Check out"}
                </AP_Button>
              </div>
            </div>
          )}
          <div className="flex items-baseline justify-between border-b border-slate-100 pb-2">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">This week</span>
            <span className="text-sm font-semibold tabular-nums text-slate-800">{hm(data.weekMinutes)}</span>
          </div>
          {/* Said in the panel rather than in a help page nobody opens: the rule is new,
              and on a phone it bites the first time somebody switches apps. */}
          <p className="mt-2 text-[11px] leading-snug text-slate-500">
            Closing this site checks you out — including shutting the laptop or losing your connection. On a phone, so does
            switching to another app.
          </p>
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
                  {guessed.endedBy === "DISCONNECT" ? (
                    <>
                      Your {dayOf(guessed.startedAt)} shift ended at <strong>{clock(guessed.endedAt)}</strong>, when this site
                      stopped answering.
                    </>
                  ) : (
                    <>
                      A shift from {dayOf(guessed.startedAt)} was left running, so it was closed for you at{" "}
                      <strong>{clock(guessed.endedAt)}</strong>.
                    </>
                  )}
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
