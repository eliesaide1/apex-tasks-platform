// Loads a development plan into a running portal, through the portal's own API.
//
//   npm run import-plan -- --file <plan.json> --url https://aptasks.apexlb.tech --email <admin>
//   APEX_PASSWORD=… npm run import-plan -- --file <plan.json> --url … --email … --commit
//
// Without --commit it changes nothing and prints what it would create, which is the
// mode worth running first: a plan of this size is a few hundred rows, and the only
// cheap moment to notice a wrong assignee or a missing project is before any of it
// exists.
//
// It goes through HTTP rather than the database on purpose. Every rule the portal
// enforces — approval, ownership, who may hold a task, what a valid estimate is — lives
// in the services behind these endpoints, and a script writing straight to Mongo would
// be inventing its own answer to each one. The cost is needing an admin's password; the
// gain is that an imported request is indistinguishable from a typed one.
//
// Re-running is safe: a request whose title already exists is skipped, so an import that
// dies halfway can simply be run again.
import { readFileSync } from "node:fs";

type PlanTask = {
  title: string;
  description?: string | null;
  kind?: string;
  estimateHours?: number | null;
  dueDate?: string | null;
  assignee?: string | null;
};
type PlanRequest = {
  ref?: string;
  title: string;
  type?: string;
  priority?: string;
  dueDate?: string | null;
  description?: string | null;
  assignee?: string | null;
  tasks: PlanTask[];
};
type Plan = {
  project: { code: string; name: string; description?: string; team?: string };
  requests: PlanRequest[];
};

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const file = flag("file");
const base = (flag("url") ?? "http://localhost:4000").replace(/\/$/, "");
const email = flag("email");
const password = process.env.APEX_PASSWORD;
const commit = args.includes("--commit");

if (!file || !email) {
  console.error("Usage: npm run import-plan -- --file <plan.json> --url <portal url> --email <admin email> [--commit]");
  console.error("The password is read from APEX_PASSWORD so it stays out of your shell history.");
  process.exit(1);
}
if (commit && !password) {
  console.error("Set APEX_PASSWORD to the admin account's password.");
  process.exit(1);
}

const plan: Plan = JSON.parse(readFileSync(file, "utf8"));

// The session cookie, carried by hand: this is a script, not a browser.
let cookie = "";

async function api(method: string, path: string, body?: unknown) {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      // The portal refuses any write without it (Middleware/csrf.ts).
      "x-requested-with": "apex",
      ...(cookie ? { cookie } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0]!;
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${data?.error ?? text}`);
  return data;
}

/** Every object in a response that looks like a request, however the payload is nested. */
function titlesIn(value: unknown, found = new Set<string>()) {
  if (Array.isArray(value)) value.forEach((v) => titlesIn(v, found));
  else if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    if (typeof o.title === "string" && typeof o.number === "number") found.add(o.title.trim().toLowerCase());
    Object.values(o).forEach((v) => titlesIn(v, found));
  }
  return found;
}

try {
  if (!commit) console.log("DRY RUN — nothing will be created. Add --commit to write.\n");

  if (password) {
    await api("POST", "/auth/login", { email, password });
    console.log(`Signed in to ${base} as ${email}.`);
  } else {
    console.log(`No APEX_PASSWORD set — checking the plan itself only.\n`);
  }

  const people = new Map<string, string>();
  let projectId: string | null = null;

  if (password) {
    const lookups = await api("GET", "/lookups");
    for (const u of lookups.users ?? []) people.set(String(u.name).trim().toLowerCase(), String(u.id));

    const existing = (lookups.projects ?? []).find((p: { code: string }) => p.code === plan.project.code);
    if (existing) {
      projectId = String(existing.id);
      console.log(`Project ${plan.project.code} already exists.`);
    } else if (commit) {
      const team = (lookups.departments ?? []).find(
        (d: { name: string }) => d.name.trim().toLowerCase() === (plan.project.team ?? "").trim().toLowerCase(),
      );
      const created = await api("POST", "/projects", {
        code: plan.project.code,
        name: plan.project.name,
        description: plan.project.description ?? "",
        department: team?.id ?? null,
        color: "#00b3a4",
      });
      projectId = String(created.id ?? created.project?.id);
      console.log(`Created project ${plan.project.code} – ${plan.project.name}.`);
    } else {
      console.log(`Would create project ${plan.project.code} – ${plan.project.name}.`);
    }
  }

  // Names in the plan have to match accounts in the portal. Checked up front and all at
  // once: finding out on request 19 that a name was never going to resolve means 18
  // requests already exist and the rest do not.
  const wanted = new Set<string>();
  for (const r of plan.requests) {
    if (r.assignee) wanted.add(r.assignee);
    for (const t of r.tasks) if (t.assignee) wanted.add(t.assignee);
  }
  if (password) {
    const unmatched = [...wanted].filter((n) => !people.has(n.trim().toLowerCase()));
    if (unmatched.length) {
      console.error(`\nNo account matches: ${unmatched.join(", ")}`);
      console.error("Add them in Admin → Users, or correct the names in the plan, then run again.");
      process.exit(1);
    }
    console.log(`Matched ${wanted.size} assignee(s) to accounts.`);
  }

  const seen = password ? titlesIn(await api("GET", "/tasks")) : new Set<string>();
  const idOf = (name?: string | null) => (name ? (people.get(name.trim().toLowerCase()) ?? null) : null);

  let made = 0, skipped = 0, tasks = 0;
  for (const r of plan.requests) {
    if (seen.has(r.title.trim().toLowerCase())) {
      console.log(`  skip   ${r.ref ?? ""} ${r.title} — already in the portal`);
      skipped++;
      continue;
    }
    const body = {
      project: projectId,
      title: r.title,
      description: r.description ?? "",
      type: r.type ?? "TASK",
      priority: r.priority ?? "MEDIUM",
      dueDate: r.dueDate ?? null,
      // Imported work is work already agreed — it is the plan — so it opens rather than
      // queueing behind an approval step the planning already was. Honoured only for an
      // account allowed to bypass; anyone else's lands pending, which is also correct.
      bypassApproval: true,
      tasks: r.tasks.map((t) => ({
        title: t.title,
        description: t.description ?? "",
        kind: t.kind ?? "Development",
        assignee: idOf(t.assignee ?? r.assignee),
        estimateHours: t.estimateHours ?? null,
        dueDate: t.dueDate ?? null,
        // So the task shows up on its owner's My week rather than only in the tree;
        // the server snaps whatever date it is given back to that week's Monday.
        plannedWeek: t.dueDate ?? null,
      })),
    };
    if (!commit) {
      console.log(`  would  ${r.ref ?? ""} ${r.title} → ${r.assignee} (${r.tasks.length} tasks)`);
      made++;
      tasks += r.tasks.length;
      continue;
    }
    const res = await api("POST", "/tasks", body);
    console.log(`  #${res.number}  ${r.title} → ${r.assignee} (${res.tasks.length} tasks)${res.pending ? " — PENDING approval" : ""}`);
    made++;
    tasks += res.tasks.length;
  }

  console.log(`\n${commit ? "Created" : "Would create"} ${made} request(s) and ${tasks} task(s); skipped ${skipped} already there.`);
  if (commit) {
    console.log(
      "Each assignee gets one email per request that landed on them — not one per task.\n" +
        "Requests are removed in Admin; deleting one takes its tasks with it.",
    );
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
}
