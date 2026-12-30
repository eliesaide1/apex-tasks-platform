import { useQuery } from "@tanstack/react-query";
import { Download, TriangleAlert } from "lucide-react";
import { GetAttendance, attendanceFileUrl } from "@/Shared/SharedService";
import { formatDuration } from "@/Shared/format";
import { useLookups } from "@/hooks/useLookups";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useQueryParam } from "@/hooks/useQueryParam";
import { AP_Card } from "@/components/AP_Card";
import { AP_EmptyState } from "@/components/AP_EmptyState";
import { AP_Field } from "@/components/AP_Field";
import { AP_Input } from "@/components/AP_Input";
import { AP_PageHeader } from "@/components/AP_PageHeader";
import { AP_QueryState } from "@/components/AP_QueryState";
import { AP_Select } from "@/components/AP_Select";

const hm = (mins: number) => (mins <= 0 ? "—" : formatDuration(mins));

/** Why a punch ended, where that is not simply "they pressed check out". */
const endNote: Record<string, string | null> = {
  them: null,
  running: null,
  disconnect: "site closed",
  system: "left running",
};

/** The same, but a running shift says "0 min" rather than looking like missing data. */
const dayHours = (d: { minutes: number; punches: { out: string | null }[] }) =>
  d.punches.some((p) => p.out === null) ? formatDuration(Math.max(d.minutes, 0)) : hm(d.minutes);

/**
 * Who was in, and when.
 *
 * One row per person per day: first check-in, last check-out, and the hours between. A day
 * somebody punched twice says so rather than hiding the gap, because "in at 9, out at 6"
 * over a three-hour break in the middle is not what happened.
 *
 * Cards on a phone and a table from tablet up. Ten columns scrolling sideways on a handset
 * is a table nobody reads, and this is the kind of thing that gets checked away from a desk.
 */
export default function AttendanceScreen() {
  useDocumentTitle("Attendance");
  const [from, setFrom] = useQueryParam("from");
  const [to, setTo] = useQueryParam("to");
  const [user, setUser] = useQueryParam("user");
  const query = { from: from || undefined, to: to || undefined, user: user || undefined };

  const { users } = useLookups();
  // Refreshed on its own as well as on the punch that invalidates it: the people this
  // page is about are checking in and out while it is open, and somebody else's punch has
  // no button here to hang a refresh on.
  const q = useQuery({
    queryKey: ["attendance", from, to, user],
    queryFn: () => GetAttendance(query),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  const report = q.data;

  return (
    <div>
      <AP_PageHeader
        title="Attendance"
        count={report ? report.days.length : undefined}
        description="Check-in and check-out times, day by day, in the clock of the person who punched them. A shift ends when they check out or when their site goes quiet."
        actions={
          <a
            href={attendanceFileUrl(query)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-800"
          >
            <Download className="size-4" /> Download as Excel
          </a>
        }
      />

      {/* Wraps rather than squeezes: three controls side by side on a desktop, stacked on
          a phone, with no breakpoint doing the deciding. */}
      <AP_Card className="mb-4 flex flex-wrap items-end gap-3 p-4">
        <AP_Field label="From" className="min-w-[9.5rem] flex-1">
          <AP_Input type="date" value={from || report?.from || ""} onChange={(e) => setFrom(e.target.value || null)} />
        </AP_Field>
        <AP_Field label="To" className="min-w-[9.5rem] flex-1">
          <AP_Input type="date" value={to || report?.to || ""} onChange={(e) => setTo(e.target.value || null)} />
        </AP_Field>
        <AP_Field label="Person" className="min-w-[12rem] flex-1">
          <AP_Select value={user || ""} onChange={(e) => setUser(e.target.value || null)}>
            <option value="">Everyone</option>
            {users.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </AP_Select>
        </AP_Field>
      </AP_Card>

      <AP_QueryState isLoading={q.isLoading} error={q.error}>
        {report && report.days.length === 0 ? (
          <AP_EmptyState title="Nobody checked in" description="No shifts were recorded in these dates." />
        ) : (
          <>
            {/* Phones: one card per person-day. */}
            <div className="flex flex-col gap-2 md:hidden">
              {report?.days.map((d) => (
                <AP_Card key={`${d.date}-${d.userId}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
                  <span className="text-sm font-semibold text-slate-800">{d.name}</span>
                  <span className="text-xs text-slate-500">
                    {d.weekday} {d.date}
                  </span>
                  <span className="ml-auto text-sm font-semibold tabular-nums text-slate-800">{dayHours(d)}</span>
                  {/* Wraps across as many lines as the day needs: three in-and-outs is
                      three pairs, and they are the point of the row. */}
                  <span className="flex w-full flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-600 tabular-nums">
                    {d.punches.map((p, i) => (
                      <span key={`${p.in}-${i}`} className={endNote[p.closedBy] ? "text-amber-700" : undefined}>
                        {p.in} → {p.out ?? "now"}
                        {i < d.punches.length - 1 && " ·"}
                      </span>
                    ))}
                  </span>
                </AP_Card>
              ))}
            </div>

            {/* Tablets up: the table, which is what gets exported. */}
            <AP_Card className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-3 py-3">Person</th>
                    <th className="px-3 py-3">Team</th>
                    <th className="px-3 py-3">Checked in</th>
                    <th className="px-3 py-3">Checked out</th>
                    <th className="px-3 py-3">Shifts</th>
                    <th className="px-3 py-3">Hours</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report?.days.map((d) => (
                    <tr key={`${d.date}-${d.userId}`}>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                        <span className="font-medium text-slate-800">{d.weekday}</span> {d.date}
                      </td>
                      <td className="px-3 py-3">
                        <span className="block font-medium text-slate-800">{d.name}</span>
                        <span className="block text-xs text-slate-500">{d.title}</span>
                      </td>
                      <td className="px-3 py-3 text-slate-600">{d.team ?? "—"}</td>
                      {/* One line per punch, the two columns stepping down together, so a
                          day somebody was in and out three times reads as three pairs
                          rather than as one long stretch. */}
                      <td className="px-3 py-3 tabular-nums text-slate-700">
                        {d.punches.map((p, i) => (
                          <span key={`${p.in}-${i}`} className="block">
                            {p.in}
                          </span>
                        ))}
                      </td>
                      <td className="px-3 py-3 tabular-nums text-slate-700">
                        {d.punches.map((p, i) => (
                          <span key={`${p.out ?? "open"}-${i}`} className="block">
                            {p.out ?? <span className="text-emerald-700">still checked in</span>}
                            {endNote[p.closedBy] && (
                              <span className="ml-1 inline-flex items-center gap-1 text-xs text-amber-700">
                                <TriangleAlert className="size-3" /> {endNote[p.closedBy]}
                              </span>
                            )}
                          </span>
                        ))}
                      </td>
                      <td className="px-3 py-3 tabular-nums text-slate-600">{d.shiftCount}</td>
                      <td className="px-3 py-3 font-semibold tabular-nums text-slate-800">{dayHours(d)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </AP_Card>

            {/* The total each person is actually judged on, kept out of the day rows so a
                long range does not have to be added up by eye. */}
            {!!report?.totals.some((t) => t.minutes > 0) && (
              <AP_Card className="mt-4 p-4">
                <h2 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Totals · {report.from} to {report.to}
                </h2>
                <ul className="flex flex-col divide-y divide-slate-100">
                  {report.totals
                    .filter((t) => t.minutes > 0)
                    .map((t) => (
                      <li key={t.id} className="flex flex-wrap items-baseline gap-x-3 py-1.5 text-sm">
                        <span className="font-medium text-slate-800">{t.name}</span>
                        <span className="text-xs text-slate-500">
                          {t.days} {t.days === 1 ? "day" : "days"}
                        </span>
                        <span className="ml-auto font-semibold tabular-nums text-slate-800">{hm(t.minutes)}</span>
                      </li>
                    ))}
                </ul>
              </AP_Card>
            )}
          </>
        )}
      </AP_QueryState>
    </div>
  );
}
