import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, X } from "lucide-react";
import { GetOrgChart } from "@/Shared/SharedService";
import type { OrgPerson } from "@/Shared/Types";
import { peopleKeys } from "@/hooks/usePeople";
import { useMe } from "@/hooks/useAuth";
import { AP_Button } from "@/components/AP_Button";
import { AP_DeptTree } from "@/components/AP_DeptTree";
import { AP_OrgChart } from "@/components/AP_OrgChart";
import { AP_OrgEditor } from "@/components/AP_OrgEditor";
import { AP_DirectoryTabs } from "@/components/AP_DirectoryTabs";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { AP_PageHeader } from "@/components/AP_PageHeader";
import { AP_QueryState } from "@/components/AP_QueryState";

export default function OrgChartScreen() {
  useDocumentTitle("Org chart");
  const user = useMe();
  const client = useQueryClient();
  const q = useQuery({ queryKey: peopleKeys.orgChart, queryFn: GetOrgChart });

  // Editing is a mode rather than always-on, so an admin reading the chart still clicks
  // a card to open somebody, and only rearranges it when that is what they came to do.
  const [editing, setEditing] = useState(false);
  const [arranging, setArranging] = useState<OrgPerson | null>(null);
  // Two charts rather than one that tries to be both: who reports to whom, and how the
  // company is divided up, are different questions with different answers.
  const [view, setView] = useState<"people" | "teams">("people");
  const canEdit = user.permissions.isAdmin;

  const refresh = () => client.invalidateQueries({ queryKey: peopleKeys.orgChart });

  return (
    <>
      <AP_PageHeader
        title="Org Chart"
        count={q.data?.people.length}
        description={
          view === "teams"
            ? "How Apex is divided up. A team sits under another when its parent is set on the team."
            : editing
              ? "Click anybody to move them, or to change where they sit among the people beside them."
              : "Who reports to whom across Apex. Click a card to open the profile."
        }
        actions={
          <>
            <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
              {(["people", "teams"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setView(v)}
                  className={
                    view === v
                      ? "rounded-md bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white"
                      : "rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
                  }
                >
                  {v === "people" ? "People" : "Teams"}
                </button>
              ))}
            </div>
            {view === "people" && canEdit && (
            <AP_Button type="button" variant={editing ? "primary" : "secondary"} onClick={() => setEditing((v) => !v)}>
              {editing ? (
                <>
                  <X className="size-4" /> Done editing
                </>
              ) : (
                <>
                  <Pencil className="size-4" /> Edit the chart
                </>
              )}
            </AP_Button>
            )}
          </>
        }
      />
      <AP_DirectoryTabs active="chart" />
      {editing && (
        <p className="mb-3 rounded-lg border border-brand-200 bg-brand-50/60 px-3 py-2 text-sm text-brand-800">
          Editing. Moving somebody takes everyone under them along, and the chart cannot be made to loop back on itself.
        </p>
      )}
      <AP_QueryState isLoading={q.isLoading} error={q.error}>
        {q.data && view === "teams" && <AP_DeptTree departments={q.data.departments} />}
        {q.data && view === "people" && (
          <AP_OrgChart
            people={q.data.people}
            departments={q.data.departments}
            initialDepth="all"
            onArrange={editing ? setArranging : undefined}
          />
        )}
      </AP_QueryState>
      <AP_OrgEditor person={arranging} people={q.data?.people ?? []} onClose={() => setArranging(null)} onSaved={refresh} />
    </>
  );
}
