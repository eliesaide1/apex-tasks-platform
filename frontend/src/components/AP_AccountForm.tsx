import type { FormEvent } from "react";
import { ROLES, ROLE_LABELS, TIMEZONES } from "@/Shared/constants";
import { formValues } from "@/Shared/SharedFunctions";
import { useLookups } from "@/hooks/useLookups";
import { AP_Button } from "./AP_Button";
import { AP_Card } from "./AP_Card";
import { AP_Field } from "./AP_Field";
import { AP_Input } from "./AP_Input";
import { AP_LinkButton } from "./AP_LinkButton";
import { AP_Select } from "./AP_Select";
import { useDeptCodes } from "@/hooks/useDeptCodes";
import { useState } from "react";

export type AccountValues = {
  name: string;
  email: string;
  title: string;
  role: string;
  department: string;
  manager: string;
  timezone: string;
  weeklyCapacityHours: number;
  /** Which client this person signs in for. Only meaningful on a Client account. */
  client?: string;
};

/** Create / edit an account (admins): name, email, title, role, team, manager, zone, capacity. */
export function AP_AccountForm({
  userId,
  values,
  submitLabel,
  pending,
  success,
  onSubmit,
}: {
  /** The account being edited (excluded from "Reports to"). */
  userId?: string;
  values: AccountValues;
  submitLabel: string;
  pending: boolean;
  success?: string | null;
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const { labelOf } = useDeptCodes();
  const { users, departments, clients } = useLookups();
  // Half of this form only means something for somebody who works here, so it follows the
  // role rather than sitting there confusing everyone else: a client signs in for a client
  // and nothing else — no team, nobody to report to, no week to have capacity in.
  const [role, setRole] = useState(values.role);
  const isClient = role === "CLIENT";
  const zones = TIMEZONES.includes(values.timezone) ? TIMEZONES : [values.timezone, ...TIMEZONES];

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    onSubmit(formValues(e.currentTarget));
  }

  return (
    <form onSubmit={submit}>
      <AP_Card className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <AP_Field label="Full name">
            <AP_Input name="name" defaultValue={values.name} required />
          </AP_Field>
          <AP_Field label="Email (sign-in)">
            <AP_Input name="email" type="email" defaultValue={values.email} required />
          </AP_Field>
          <AP_Field label="Job title" hint="e.g. CEO, COO, CTO, Social Media Manager">
            <AP_Input name="title" defaultValue={values.title} required />
          </AP_Field>
          <AP_Field label="Access role" hint="Admin: everything. Manager: assign tasks, schedules and teams. Member: own work. Client: only their own requests.">
            <AP_Select name="role" value={role} onChange={(e) => setRole(e.target.value)}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </AP_Select>
          </AP_Field>
          {isClient && (
            <AP_Field label="Signs in for" hint="They see this client's requests, and nothing else in the portal.">
              <AP_Select name="client" defaultValue={values.client ?? ""} required>
                <option value="" disabled>
                  Choose a client…
                </option>
                {clients
                  .filter((c) => !c.archived || c.id === values.client)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </AP_Select>
            </AP_Field>
          )}
          {!isClient && (
            <>
              <AP_Field label="Team">
                <AP_Select name="department" defaultValue={values.department}>
                  <option value="">— No team</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {labelOf(d.name, d.id)}
                    </option>
                  ))}
                </AP_Select>
              </AP_Field>
              <AP_Field label="Reports to">
                <AP_Select name="manager" defaultValue={values.manager}>
                  <option value="">— Nobody (top of the chart)</option>
                  {users
                    .filter((p) => p.id !== userId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.title}
                      </option>
                    ))}
                </AP_Select>
              </AP_Field>
            </>
          )}
          <AP_Field label="Time zone">
            <AP_Select name="timezone" defaultValue={values.timezone}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z.replace(/_/g, " ")}
                </option>
              ))}
            </AP_Select>
          </AP_Field>
          {!isClient && (
            <AP_Field label="Weekly capacity (hours)">
              <AP_Input name="weeklyCapacityHours" type="number" min={0} max={80} step={0.25} defaultValue={values.weeklyCapacityHours} />
            </AP_Field>
          )}
        </div>
        {success && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 ring-1 ring-emerald-200">{success}</p>}
        <div className="flex gap-2">
          <AP_Button type="submit" disabled={pending}>
            {pending ? "Saving…" : submitLabel}
          </AP_Button>
          <AP_LinkButton to="/admin/users" variant="secondary">
            Cancel
          </AP_LinkButton>
        </div>
      </AP_Card>
    </form>
  );
}
