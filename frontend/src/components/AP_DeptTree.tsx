import { useMemo } from "react";
import { Link } from "react-router";
import type { OrgDept } from "@/Shared/Types";
import { AP_EmptyState } from "./AP_EmptyState";

/**
 * The company as its teams, rather than as its people.
 *
 * Two different questions get asked of an org chart — who reports to whom, and how the
 * place is divided up — and one drawing cannot answer both without lying about one of
 * them. Software, AI and QA all sit under technology; the people in them report to
 * whoever they report to, which is frequently not the same shape.
 *
 * Drawn from `parentId` alone, so a team nobody has placed sits at the top rather than
 * disappearing — a chart that silently omits a department is worse than one that shows it
 * in the wrong place.
 */
export function AP_DeptTree({ departments }: { departments: OrgDept[] }) {
  const { roots, children } = useMemo(() => {
    const ids = new Set(departments.map((d) => d.id));
    const children = new Map<string, OrgDept[]>();
    const roots: OrgDept[] = [];
    for (const d of departments) {
      // A parent that no longer exists makes this a root, rather than an orphan nobody
      // can see.
      if (d.parentId && ids.has(d.parentId)) {
        children.set(d.parentId, [...(children.get(d.parentId) ?? []), d]);
      } else {
        roots.push(d);
      }
    }
    return { roots, children };
  }, [departments]);

  if (departments.length === 0) {
    return <AP_EmptyState title="No teams yet" description="Create one and it will appear here." />;
  }

  const render = (d: OrgDept, seen: Set<string>) => {
    if (seen.has(d.id)) return null;
    const next = new Set(seen).add(d.id);
    const kids = children.get(d.id) ?? [];
    return (
      <li key={d.id} className="relative pl-5 before:absolute before:top-0 before:left-0 before:h-full before:w-px before:bg-slate-200 last:before:h-5">
        <span className="absolute top-5 left-0 h-px w-4 bg-slate-200" />
        <Card d={d} />
        {kids.length > 0 && <ul className="mt-1">{kids.map((k) => render(k, next))}</ul>}
      </li>
    );
  };

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4">
      <ul className="min-w-max space-y-1">
        {roots.map((d) => (
          <li key={d.id}>
            <Card d={d} />
            {(children.get(d.id) ?? []).length > 0 && <ul className="mt-1">{(children.get(d.id) ?? []).map((k) => render(k, new Set([d.id])))}</ul>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One team: its name, who answers for it, and its own colour down the side. */
function Card({ d }: { d: OrgDept }) {
  return (
    <Link
      to={`/teams/${d.id}`}
      className="my-1 inline-flex min-w-56 items-center gap-3 rounded-lg border border-slate-200 bg-white py-2 pr-4 pl-3 shadow-xs hover:border-brand-300 hover:shadow-sm"
    >
      <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: d.color }} aria-hidden="true" />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-slate-900">{d.name}</span>
        <span className="block truncate text-xs text-slate-500">
          {d.lead ? `${d.lead.name}${d.lead.title ? ` · ${d.lead.title}` : ""}` : "No lead yet"}
        </span>
      </span>
    </Link>
  );
}
